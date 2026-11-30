import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Card } from '@shared/types'
import type { Route } from '../App'
import type { SessionRecord } from '../studyStats'
import { stubApi, type ApiStubs } from '../testing/api'
import { appConfig, deck, mcqCard } from '../testing/fixtures'
import { StudyScreen } from './Study'
import { RESULT_GUARD_MS } from '../keys'
import { SessionSummaryView } from './StudySummary'

const cards: Card[] = [1, 2, 3].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?` }))

function Harness() {
  const [session, setSession] = useState<SessionRecord | null>(null)
  return <StudyScreen nav={() => undefined} calibrated session={session} setSession={setSession} />
}

const setup = () => {
  const api = stubApi({
    'decks:list': () => [deck()],
    'decks:stats': () => ({}),
    'study:stats': () => undefined,
    'study:forecast': () => undefined,
    'study:history': () => undefined,
    'study:dueNext': () => null,
    'study:due': () => cards.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z', choices: ['1945', '1918'] })),
    'study:submit': (cardId) => ({
      kind: 'choice',
      verdict: 'correct',
      mark: { id: `mark-${cardId}` },
      log: { id: `log-${cardId}`, rating: 3 },
      chosen: '1945',
      correct: '1945'
    })
  })
  render(<Harness />)
  return api
}

const bar = () => screen.getByRole('progressbar')
const answer = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('radio', { name: /1945/ }))
  await user.click(screen.getByRole('button', { name: /Submit/ }))
  await screen.findByRole('button', { name: /Next/ })
}

describe('Study session progress bar', () => {
  it('advances when each card is answered, fills on the last card, and replaces the "i / N" text', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')

    expect(bar().getAttribute('aria-valuenow')).toBe('0')
    expect(bar().getAttribute('aria-valuemax')).toBe('3')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 3')
    expect(screen.queryByText(/1 \/ 3/)).toBeNull()
    // The text sits beside the bar; hovering shows no popup.
    expect(screen.getByText('Question 1 of 3', { selector: '.session-progress-text' })).toBeTruthy()
    await user.hover(bar())
    expect(screen.queryByRole('tooltip')).toBeNull()

    await answer(user)
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    // Focus goes to the action row's Next button, not the bar.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Next/ }))

    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 2 of 3')
    expect(screen.getByText('Question 2 of 3', { selector: '.session-progress-text' })).toBeTruthy()
    expect(document.activeElement).not.toBe(bar())

    await answer(user)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 3?')
    await answer(user)
    // The last card's outcome is recorded: full before the summary shows.
    expect(bar().getAttribute('aria-valuenow')).toBe('3')
    expect((bar().querySelector('.session-progress-fill') as HTMLElement).style.width).toBe('100%')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 3 of 3')
  })

  it('is not a tab stop, and number keys and Enter work as before', async () => {
    const user = userEvent.setup()
    const api = setup()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    // Focus starts on the option list; Shift+Tab does not land on the bar.
    expect(document.activeElement).toBe(screen.getByRole('radiogroup'))
    await user.tab({ shift: true })
    expect(document.activeElement).not.toBe(bar())
    expect(bar().hasAttribute('tabindex')).toBe(false)
    screen.getByRole('radiogroup').focus()

    await user.keyboard('1')
    expect(screen.getByRole('radio', { name: /1945/ }).getAttribute('aria-checked')).toBe('true')
    await user.keyboard('{Enter}')
    await screen.findByRole('button', { name: /Next/ })
    expect(api.callsTo('study:submit')).toEqual([['card-1', '1945', expect.any(Number), null]])
    // The badge says Correct; no line repeats it.
    expect(screen.getByText('Correct', { selector: '.badge' })).toBeTruthy()
    expect(screen.queryByText('Correct.')).toBeNull()
  })
})

/** A session of `n` MCQ cards; `wrong(cardId, attempt)` decides which answers are marked wrong (rating 1). */
const setupRetry = (n: number, wrong: (cardId: string, attempt: number) => boolean, extra: ApiStubs = {}) => {
  const deckCards = Array.from({ length: n }, (_, k) => mcqCard({ id: `card-${k + 1}`, question: `Question ${k + 1}?` }))
  const attempts = new Map<string, number>()
  const api = stubApi({
    'decks:list': () => [deck()],
    'decks:stats': () => ({}),
    'study:stats': () => undefined,
    'study:forecast': () => undefined,
    'study:dueNext': () => null,
    'study:due': () => deckCards.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z', choices: ['1945', '1918'] })),
    'study:submit': (cardId) => {
      const attempt = (attempts.get(cardId) ?? 0) + 1
      attempts.set(cardId, attempt)
      const bad = wrong(cardId, attempt)
      return {
        kind: 'choice',
        verdict: bad ? 'wrong' : 'correct',
        mark: { id: `mark-${cardId}-${attempt}` },
        log: { id: `log-${cardId}-${attempt}`, rating: bad ? 1 : 3 },
        chosen: '1945',
        correct: bad ? '1918' : '1945'
      }
    },
    ...extra
  })
  render(<Harness />)
  return api
}

const badge = () => screen.queryByText('Retry', { selector: '.badge' })
const answerAndNext = async (user: ReturnType<typeof userEvent.setup>, question: string) => {
  await screen.findByText(question)
  await answer(user)
  await user.click(screen.getByRole('button', { name: /Next/ }))
}
const submitted = (api: ReturnType<typeof setupRetry>) => api.callsTo('study:submit').map(([id]) => id)

describe('Study session reworded questions', () => {
  it('shows the reworded question the queue asks, submits its id, and keeps it on the retry', async () => {
    const user = userEvent.setup()
    const deckCards = [1, 2].map((k) => mcqCard({ id: `card-${k}`, question: `Question ${k}?` }))
    const api = setupRetry(2, (id, attempt) => id === 'card-1' && attempt === 1, {
      'study:due': () =>
        deckCards.map((card, k) => ({
          card,
          due_at: '2026-01-01T00:00:00.000Z',
          choices: ['1945', '1918'],
          ...(k === 0 ? { variant: { id: 'v1', text: 'Reworded 1?' } } : {})
        }))
    })
    const reworded = () => screen.queryByText('Reworded', { selector: '.badge' })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Reworded 1?')
    expect(reworded()).toBeTruthy()
    await answerAndNext(user, 'Reworded 1?')
    expect(screen.queryByText('Question 1?')).toBeNull()
    await screen.findByText('Question 2?')
    // The card's own question: no badge.
    expect(reworded()).toBeNull()
    await answerAndNext(user, 'Question 2?')
    await screen.findByText('Reworded 1?')
    expect(reworded()).toBeTruthy()
    // The retry keeps the same wording.
    await answerAndNext(user, 'Reworded 1?')
    expect(api.callsTo('study:submit').map(([id, , , variant]) => [id, variant])).toEqual([
      ['card-1', 'v1'],
      ['card-2', null],
      ['card-1', 'v1']
    ])
  })
})

describe('Study session retries of missed cards', () => {
  it('brings a wrong card back after three more cards, grows the total, and shows a Retry badge', async () => {
    const user = userEvent.setup()
    const api = setupRetry(5, (id, attempt) => id === 'card-1' && attempt === 1)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    expect(badge()).toBeNull()
    expect(bar().getAttribute('aria-valuemax')).toBe('5')
    await answerAndNext(user, 'Question 1?')

    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuemax')).toBe('6')
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 2 of 6')
    expect(screen.getByText('Question 2 of 6', { selector: '.session-progress-text' })).toBeTruthy()
    expect(badge()).toBeNull()

    await answerAndNext(user, 'Question 2?')
    await answerAndNext(user, 'Question 3?')
    await answerAndNext(user, 'Question 4?')
    // The retry: a normal review through study:submit, with a Retry badge.
    await screen.findByText('Question 1?')
    expect(badge()).not.toBeNull()
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 5 of 6')
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 5?')
    expect(badge()).toBeNull()
    await answerAndNext(user, 'Question 5?')

    // Correct on its retry, so it did not come back; the session ends after 6 answers.
    await screen.findByText(/Session complete · 5 cards/)
    expect(submitted(api)).toEqual(['card-1', 'card-2', 'card-3', 'card-4', 'card-1', 'card-5'])
    expect(screen.getByText(/recalled ·/).textContent).toBe('4 recalled · 1 missed')
    expect(screen.getByText(/1 retry of missed cards/)).toBeTruthy()
    const missed = screen.getAllByRole('listitem')
    expect(missed).toHaveLength(1)
    expect(missed[0].textContent).toBe('Question 1? · 1 retry')
  })

  it('does not bring back a missed card that the rating suspended as a leech', async () => {
    const user = userEvent.setup()
    const api = setupRetry(2, () => false, {
      'study:submit': (cardId) => ({
        kind: 'choice',
        verdict: cardId === 'card-1' ? 'wrong' : 'correct',
        mark: { id: `mark-${cardId}` },
        log: { id: `log-${cardId}`, rating: cardId === 'card-1' ? 1 : 3 },
        chosen: '1945',
        correct: '1945',
        ...(cardId === 'card-1' ? { becameLeech: true, leechSuspended: true } : {})
      })
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuemax')).toBe('2')
    await answerAndNext(user, 'Question 2?')
    await screen.findByText(/Session complete · 2 cards/)
    expect(submitted(api)).toEqual(['card-1', 'card-2'])
  })

  it('brings a card back again each time its retry is rated Again, and a missed last card comes back at the end', async () => {
    const user = userEvent.setup()
    const api = setupRetry(2, (id, attempt) => id === 'card-2' && attempt <= 2)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    // The last card is missed: it comes back at the end.
    await answerAndNext(user, 'Question 2?')
    await screen.findByText('Question 2?')
    expect(badge()).not.toBeNull()
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 3 of 3')
    // Missed again on its retry: it comes back once more.
    await answerAndNext(user, 'Question 2?')
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 4 of 4')
    await answerAndNext(user, 'Question 2?')

    await screen.findByText(/Session complete · 2 cards/)
    expect(submitted(api)).toEqual(['card-1', 'card-2', 'card-2', 'card-2'])
    expect(screen.getByRole('listitem').textContent).toBe('Question 2? · 2 retries')
  })

  it('does not bring back cards rated Hard, Good or Easy', async () => {
    const user = userEvent.setup()
    const manual = [1, 2, 3].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null, manual_marking: true }))
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => manual.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': () => ({ kind: 'manual', answerKey: '1945' }),
      'study:manualRate': (cardId, grade) => ({ id: `log-${cardId}`, rating: grade })
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    for (const [n, label] of [
      [1, 'Hard'],
      [2, 'Good'],
      [3, 'Easy']
    ] as const) {
      await screen.findByText(`Question ${n}?`)
      await user.type(screen.getByRole('textbox'), 'in 1945')
      await user.click(screen.getByRole('button', { name: /Submit/ }))
      await user.click(await screen.findByRole('button', { name: new RegExp(label) }))
      await user.click(await screen.findByRole('button', { name: /Next/ }))
    }
    await screen.findByText(/Session complete · 3 cards/)
    expect(api.callsTo('study:manualRate').map(([id, g]) => [id, g])).toEqual([
      ['card-1', 2],
      ['card-2', 3],
      ['card-3', 4]
    ])
    expect(api.callsTo('study:submit')).toHaveLength(3)
  })

  it('brings an unsure card back only once it is self-rated Again', async () => {
    const user = userEvent.setup()
    const free = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null }))
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => free.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': (cardId) => ({
        kind: 'marked',
        mark: { id: `mark-${cardId}`, results: {} },
        decision: { verdict: 'unsure', subtype: null, reason: 'unclear wording' },
        log: null,
        answerKey: '1945'
      }),
      'study:selfRate': (cardId, _markId, grade) => ({ id: `log-${cardId}`, rating: grade })
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    const answerUnsure = async (question: string, label: string) => {
      await screen.findByText(question)
      await user.type(screen.getByRole('textbox'), 'in 1945')
      await user.click(screen.getByRole('button', { name: /Submit/ }))
      await user.click(await screen.findByRole('button', { name: new RegExp(label) }))
      await user.click(await screen.findByRole('button', { name: /Next/ }))
    }
    await answerUnsure('Question 1?', 'Again')
    await answerUnsure('Question 2?', 'Good')
    await screen.findByText('Question 1?')
    expect(badge()).not.toBeNull()
    await answerUnsure('Question 1?', 'Good')
    await screen.findByText(/Session complete · 2 cards/)
    expect(api.callsTo('study:selfRate').map(([id, , g]) => [id, g])).toEqual([
      ['card-1', 1],
      ['card-2', 3],
      ['card-1', 3]
    ])
  })

  it('does not bring back a wrong answer whose appeal resolves to Good', async () => {
    const user = userEvent.setup()
    const free = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null }))
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => free.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': (cardId) => ({
        kind: 'marked',
        mark: { id: `mark-${cardId}`, results: {} },
        decision: { verdict: 'wrong', subtype: null, reason: 'Not the right year.' },
        log: { id: `log-${cardId}`, rating: 1 },
        answerKey: '1945'
      }),
      'appeals:open': () => ({ id: 'appeal-1' }),
      'appeals:get': () => ({ id: 'appeal-1', transcript: [], proposal: null, closed_at: '2026-01-01T00:00:00.000Z' }),
      'appeals:context': () => ({ card: null, mark: null }),
      // The overturn supersedes the Again entry with a Good one for the same mark.
      'history:log': (cardId) => [
        { mark_id: `mark-${cardId}`, superseded_by: null, rating: 3 },
        { mark_id: `mark-${cardId}`, superseded_by: 'later', rating: 1 }
      ]
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.type(screen.getByRole('textbox'), 'in 1918')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Dispute/ }))
    await user.click(await screen.findByRole('button', { name: /Done/ }))
    await user.click(await screen.findByRole('button', { name: /Next/ }))

    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuemax')).toBe('2')
    await user.type(screen.getByRole('textbox'), 'in 1918')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Next/ }))
    // Card 2 was missed, so it is the only one that comes back.
    await screen.findByText('Question 2?')
    expect(badge()).not.toBeNull()
    expect(api.callsTo('study:submit').map(([id]) => id)).toEqual(['card-1', 'card-2'])
    expect(api.callsTo('history:log')).toEqual([['card-1']])
  })

  it('retries missed cards in a study-ahead session', async () => {
    const user = userEvent.setup()
    // A forecast with cards due on 2 Jan, so the calendar offers to study ahead to it.
    const api = setupRetry(2, (id, attempt) => id === 'card-1' && attempt === 1, {
      'study:forecast': (_deckIds, month) => ({
        today: '2030-01-01',
        month,
        days: [{ date: '2030-01-02', count: 2, byDeck: { 'deck-1': 2 } }],
        aheadCounts: { '2030-01-02': 2 },
        nextDue: null,
        perCard: { ms: 45_000, estimated: false }
      })
    })
    await user.click(await screen.findByRole('button', { name: /: 2 due$/ }))
    await user.click(await screen.findByRole('button', { name: /Study ahead: 2 cards/ }))
    await screen.findByText(/Studying ahead to/)
    expect(api.callsTo('study:due')[0][1]).toBe('2030-01-02')

    await answerAndNext(user, 'Question 1?')
    await answerAndNext(user, 'Question 2?')
    // Missed card 1 comes back at the end, with fewer than three cards left.
    await screen.findByText('Question 1?')
    expect(badge()).not.toBeNull()
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 3 of 3')
    await answerAndNext(user, 'Question 1?')
    await screen.findByText(/Session complete · 2 cards/)
    expect(submitted(api)).toEqual(['card-1', 'card-2', 'card-1'])
  })

  it('reshuffles a retried multiple-choice card, and its number keys choose the option shown', async () => {
    const user = userEvent.setup()
    // With random() = 0 the two options swap, so the retry shows 1918 first.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    try {
      const api = setupRetry(2, (id, attempt) => id === 'card-1' && attempt === 1)
      await user.click(await screen.findByRole('button', { name: /Start session/ }))
      await answerAndNext(user, 'Question 1?')
      await answerAndNext(user, 'Question 2?')
      await screen.findByText('Question 1?')
      expect(badge()).not.toBeNull()
      expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['11918', '21945'])
      await user.keyboard('2')
      expect(screen.getByRole('radio', { name: /1945/ }).getAttribute('aria-checked')).toBe('true')
      await user.keyboard('{Enter}')
      await screen.findByRole('button', { name: /Next/ })
      expect(api.callsTo('study:submit')[2]).toEqual(['card-1', '1945', expect.any(Number), null])
    } finally {
      random.mockRestore()
    }
  })
})

describe('Study session summary marker counts', () => {
  it('shows no Marker line after a session of only multiple-choice cards', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    for (const n of [1, 2, 3]) {
      await answerAndNext(user, `Question ${n}?`)
    }
    await screen.findByText(/Session complete · 3 cards/)
    expect(screen.getByText(/recalled ·/).textContent).toBe('3 recalled · 0 missed')
    expect(screen.queryByText(/Marker:/)).toBeNull()
  })

  it('counts only the answers the marker marked, per answer, and still counts multiple-choice cards as recalled', async () => {
    const user = userEvent.setup()
    const free = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null }))
    const mcq = mcqCard({ id: 'card-3', question: 'Question 3?' })
    const attempts = new Map<string, number>()
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => [
        ...free.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
        { card: mcq, due_at: '2026-01-01T00:00:00.000Z', choices: ['1945', '1918'] }
      ],
      'study:submit': (cardId) => {
        if (cardId === 'card-3') {
          return { kind: 'choice', verdict: 'correct', mark: { id: 'mark-3' }, log: { id: 'log-3', rating: 3 }, chosen: '1945', correct: '1945' }
        }
        const attempt = (attempts.get(cardId) ?? 0) + 1
        attempts.set(cardId, attempt)
        // Card 2 is wrong the first time (so it is retried), then correct.
        const bad = cardId === 'card-2' && attempt === 1
        return {
          kind: 'marked',
          mark: { id: `mark-${cardId}-${attempt}`, results: {} },
          decision: bad ? { verdict: 'wrong', subtype: 'misconception', reason: 'Not the right year.' } : { verdict: 'correct', subtype: null, reason: 'Right.' },
          log: { id: `log-${cardId}-${attempt}`, rating: bad ? 1 : 3 },
          answerKey: '1945'
        }
      }
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    const answerFree = async (question: string) => {
      await screen.findByText(question)
      await user.type(screen.getByRole('textbox'), 'in 1945')
      await user.click(screen.getByRole('button', { name: /Submit/ }))
      await user.click(await screen.findByRole('button', { name: /Next/ }))
    }
    await answerFree('Question 1?')
    await answerFree('Question 2?')
    await answerAndNext(user, 'Question 3?')
    await answerFree('Question 2?')

    await screen.findByText(/Session complete · 3 cards/)
    expect(screen.getByText(/recalled ·/).textContent).toBe('2 recalled · 1 missed')
    // Three marker-marked answers (the retry included); the multiple-choice answer is not among them.
    expect(screen.getByText(/Marker:/).textContent).toBe('Marker: 2 correct · 1 wrong · wrong because: 1 misconception')
  })

  it('shows only the non-zero marker counts: 1 correct and 1 wrong, with a multiple-choice answer left out', async () => {
    stubApi({ 'study:dueNext': () => null })
    // As the Study screen records them: the multiple-choice answer has no marker verdict.
    const entry = { disputed: false, changedByAppeal: false }
    const session: SessionRecord = {
      entries: [
        { ...entry, cardId: 'a', question: 'a?', auto: { verdict: 'correct', subtype: null }, grade: 3 },
        { ...entry, cardId: 'b', question: 'b?', auto: { verdict: 'wrong', subtype: 'misconception' }, grade: 1 },
        { ...entry, cardId: 'm', question: 'm?', auto: null, grade: 3 }
      ],
      startedAt: 0,
      endedAt: 1,
      aheadTo: null,
      deckIds: []
    }
    render(<SessionSummaryView session={session} nav={() => undefined} onBack={() => undefined} />)
    expect(screen.getByText(/recalled ·/).textContent).toBe('2 recalled · 1 missed')
    const line = screen.getByText(/Marker:/)
    const reasons = line.querySelector('.muted')?.textContent ?? ''
    expect(line.textContent!.slice(0, line.textContent!.length - reasons.length)).toBe('Marker: 1 correct · 1 wrong')
    expect(reasons).toBe(' · wrong because: 1 misconception')
  })
})

describe('Study keyboard: lobby deck picker and summary', () => {
  it('Esc in the deck picker returns focus to it without starting a session; Tab goes through its footer to Start session', async () => {
    const user = userEvent.setup()
    const api = setup()
    const start = await screen.findByRole('button', { name: /Start session/ })
    expect(document.activeElement).toBe(start)
    const picker = document.querySelector<HTMLButtonElement>('.picker-button')!
    picker.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('option', { name: 'History' })
    await user.keyboard('{ArrowDown}{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(picker)

    await user.keyboard('{ArrowDown}')
    await screen.findByRole('option', { name: 'History' })
    await user.keyboard(' ')
    expect(picker.textContent).toContain('History')
    // Through the list's footer, then on to Start session.
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Select shown' }))
    await user.tab()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(start)
    expect(api.callsTo('study:due')).toEqual([])
  })

  it('going back from a missed card puts focus on its link in the summary', async () => {
    const user = userEvent.setup()
    // The app's routing in small: the card page's back button goes to the route it was given.
    function Routed() {
      const [session, setSession] = useState<SessionRecord | null>(null)
      const [route, setRoute] = useState<Route>({ name: 'study' })
      return route.name === 'study' ? (
        <StudyScreen nav={setRoute} calibrated session={session} setSession={setSession} focusMissed={route.focusMissed} />
      ) : route.name === 'card' ? (
        <button onClick={() => setRoute(route.back!)}>Back from {route.id}</button>
      ) : null
    }
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:history': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => cards.slice(0, 2).map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z', choices: ['1945', '1918'] })),
      'study:submit': (cardId) => {
        const first = !seen.has(cardId)
        seen.add(cardId)
        return {
          kind: 'choice',
          verdict: first ? 'wrong' : 'correct',
          mark: { id: `mark-${cardId}` },
          log: { id: `log-${cardId}`, rating: first ? 1 : 3 },
          chosen: '1945',
          correct: first ? '1918' : '1945'
        }
      }
    })
    const seen = new Set<string>()
    render(<Routed />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await answerAndNext(user, 'Question 2?')
    await answerAndNext(user, 'Question 1?')
    await answerAndNext(user, 'Question 2?')
    await screen.findByText(/Session complete · 2 cards/)
    const back = screen.getByRole('button', { name: /^Back/ })
    expect(document.activeElement).toBe(back)

    // The missed links come before Back in Tab order.
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Question 2?' }))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Question 1?' }))
    await user.tab()
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Back from card-2' }))
    await screen.findByText(/Session complete · 2 cards/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Question 2?' }))

    // Back to the lobby and a new session: its summary opens on Back, not on the old session's link.
    seen.clear()
    await user.click(screen.getByRole('button', { name: /^Back/ }))
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await answerAndNext(user, 'Question 2?')
    await answerAndNext(user, 'Question 1?')
    await answerAndNext(user, 'Question 2?')
    await screen.findByText(/Session complete · 2 cards/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Back/ }))
  })
})

describe('Study undo rating', () => {
  const undoStub = { 'study:undo': () => ({ due_at: '2026-01-01T00:00:00.000Z' }) }
  const undoButton = () => screen.getByRole('button', { name: /Undo last answer/ }) as HTMLButtonElement
  const freeSetup = (verdict: 'correct' | 'wrong', extra: ApiStubs = {}) => {
    const free = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null }))
    let n = 0
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => free.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': (cardId) => {
        n++
        return {
          kind: 'marked',
          mark: { id: `mark-${cardId}-${n}`, results: {} },
          decision: verdict === 'correct' ? { verdict, subtype: null, reason: '' } : { verdict, subtype: null, reason: 'Not the right year.' },
          log: { id: `log-${cardId}-${n}`, rating: verdict === 'correct' ? 3 : 1 },
          answerKey: '1945'
        }
      },
      ...undoStub,
      ...extra
    })
    render(<Harness />)
    return api
  }
  const submitFree = async (user: ReturnType<typeof userEvent.setup>, question: string) => {
    await screen.findByText(question)
    await user.type(screen.getByRole('textbox'), 'in 1945')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await screen.findByRole('button', { name: /Next/ })
  }

  it('Ctrl+Z on another card brings the rated card back unanswered, and the summary lists it once', async () => {
    const user = userEvent.setup()
    const api = setupRetry(3, () => false, undoStub)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    expect(undoButton().disabled).toBe(true)
    expect(undoButton().textContent).toContain('Ctrl+Z')
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    expect(undoButton().disabled).toBe(false)
    // Focus outside a text field: the option list.
    expect(document.activeElement).toBe(screen.getByRole('radiogroup'))
    await user.keyboard('{Control>}z{/Control}')
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:undo')).toEqual([['log-card-1-1']])
    expect(screen.queryByRole('button', { name: /Next/ })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('radiogroup'))
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 3')
    expect(bar().getAttribute('aria-valuenow')).toBe('0')

    await answerAndNext(user, 'Question 1?')
    await answerAndNext(user, 'Question 2?')
    await answerAndNext(user, 'Question 3?')
    await screen.findByText(/Session complete · 3 cards/)
    expect(screen.getByText(/recalled ·/).textContent).toBe('3 recalled · 0 missed')
    expect(submitted(api)).toEqual(['card-1', 'card-1', 'card-2', 'card-3'])
  })

  it('takes back the retry an undone Again put in, so the total returns to the original', async () => {
    const user = userEvent.setup()
    const api = setupRetry(5, (id, attempt) => id === 'card-1' && attempt === 1, undoStub)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuemax')).toBe('6')
    await user.click(undoButton())
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:undo')).toEqual([['log-card-1-1']])
    expect(bar().getAttribute('aria-valuemax')).toBe('5')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 5')
    for (const q of ['Question 1?', 'Question 2?', 'Question 3?', 'Question 4?', 'Question 5?']) await answerAndNext(user, q)
    await screen.findByText(/Session complete · 5 cards/)
    expect(screen.queryByText(/retr(y|ies) of missed cards/)).toBeNull()
    expect(submitted(api)).toEqual(['card-1', 'card-1', 'card-2', 'card-3', 'card-4', 'card-5'])
  })

  it('undoes newest first, and from the summary returns to the last card', async () => {
    const user = userEvent.setup()
    const api = setupRetry(3, () => false, undoStub)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    for (const q of ['Question 1?', 'Question 2?', 'Question 3?']) await answerAndNext(user, q)
    await screen.findByText(/Session complete · 3 cards/)
    // Back keeps the summary's first focus; Undo last answer sits beside it.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Back/ }))
    await user.click(undoButton())
    await screen.findByText('Question 3?')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 3 of 3')
    await user.click(undoButton())
    await screen.findByText('Question 2?')
    await user.click(undoButton())
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:undo')).toEqual([['log-card-3-1'], ['log-card-2-1'], ['log-card-1-1']])
    expect(undoButton().disabled).toBe(true)
  })

  it('undoes the card on screen back to its question; Ctrl+Z in the answer box undoes no rating', async () => {
    const user = userEvent.setup()
    const api = freeSetup('correct')
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await submitFree(user, 'Question 1?')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Next/ }))
    await user.keyboard('{Control>}z{/Control}')
    await screen.findByRole('button', { name: /Submit/ })
    expect(api.callsTo('study:undo')).toEqual([['log-card-1-1']])
    expect(screen.getByText('Question 1?')).toBeTruthy()
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(box.value).toBe('')
    expect(box.disabled).toBe(false)
    expect(document.activeElement).toBe(box)
    expect(bar().getAttribute('aria-valuenow')).toBe('0')

    await submitFree(user, 'Question 1?')
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 2?')
    expect(document.activeElement).toBe(screen.getByRole('textbox'))
    await user.keyboard('{Control>}z{/Control}')
    // Shift and Alt variants never undo a rating either.
    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}')
    expect(api.callsTo('study:undo')).toHaveLength(1)
    expect(screen.getByText('Question 2?')).toBeTruthy()
  })

  it('undoes the Easy rating that replaced Good', async () => {
    const user = userEvent.setup()
    const api = setupRetry(2, () => false, { ...undoStub, 'study:easy': () => ({ id: 'log-easy', rating: 4 }) })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await answer(user)
    await user.click(screen.getByRole('button', { name: /That was easy/ }))
    await screen.findByText('Question 2?')
    await user.click(undoButton())
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:easy')).toEqual([['log-card-1-1']])
    expect(api.callsTo('study:undo')).toEqual([['log-easy']])
  })

  it('stops at a disputed answer, with the reason shown', async () => {
    const user = userEvent.setup()
    const api = freeSetup('wrong', {
      'appeals:open': () => ({ id: 'appeal-1' }),
      'appeals:get': () => ({ id: 'appeal-1', transcript: [], proposal: null, closed_at: '2026-01-01T00:00:00.000Z' }),
      'appeals:context': () => ({ card: null, mark: null }),
      'history:log': () => []
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await submitFree(user, 'Question 1?')
    expect(undoButton().disabled).toBe(false)
    await user.click(screen.getByRole('button', { name: /Dispute/ }))
    await user.click(await screen.findByRole('button', { name: /Done/ }))
    await screen.findByRole('button', { name: /Next/ })
    expect(undoButton().disabled).toBe(true)
    expect(screen.getByText('Undo stops at a disputed answer.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 2?')
    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Control>}z{/Control}')
    expect(undoButton().disabled).toBe(true)
    expect(api.callsTo('study:undo')).toEqual([])
  })

  it('shows a refused undo and leaves the session as it was', async () => {
    const user = userEvent.setup()
    setupRetry(2, () => false, {
      'study:undo': () => {
        throw new Error('this card’s deck is archived')
      }
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    await user.click(undoButton())
    await screen.findByText('this card’s deck is archived')
    expect(screen.getByText('Question 2?')).toBeTruthy()
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 2 of 2')
  })
})

describe('Study lobby: daily limits', () => {
  const lobbyStats = (over: Record<string, unknown> = {}) => ({
    due: 500,
    toStudy: 30,
    heldBack: { new: 470, review: 0 },
    perCard: { ms: 45_000, estimated: false },
    retention: { reviews: 0, share: null, autoShare: null, daily: [] },
    maturity: { mature: 0, daily: [] },
    ...over
  })
  const setupLimits = (stats = lobbyStats(), decks = [deck()]) => {
    const api = stubApi({
      'decks:list': () => decks,
      'decks:stats': () => ({}),
      'config:get': () => appConfig(),
      'study:stats': () => stats,
      'study:forecast': () => undefined,
      'study:history': () => undefined,
      'study:due': () => cards.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z', choices: ['1945', '1918'] })),
      'study:submit': (cardId) => ({
        kind: 'choice',
        verdict: 'correct',
        mark: { id: `mark-${cardId}` },
        log: { id: `log-${cardId}`, rating: 3 },
        chosen: '1945',
        correct: '1945'
      }),
      'study:undo': () => ({ due_at: '2026-01-01T00:00:00.000Z' })
    })
    render(<Harness />)
    return api
  }

  it('reads "30 to study today · 500 due", estimates for the 30, and says what is held back and why', async () => {
    setupLimits()
    const counts = await screen.findByTestId('lobby-counts')
    expect(counts.textContent).toBe('30 to study today · 500 due · ~23 min')
    expect(screen.getByTestId('held-back').textContent).toBe(
      "470 new cards held back by daily limits. Each deck has its own daily limit, and a parent deck's limit also covers its subdecks."
    )
  })

  it('"Study them anyway" from the keyboard asks for every due card and shows the Beyond daily limits badge', async () => {
    const user = userEvent.setup()
    const api = setupLimits()
    await screen.findByTestId('held-back')
    // Start session keeps its default focus; Tab moves on to Study them anyway, and Enter activates it.
    const start = screen.getByRole('button', { name: /Start session/ })
    expect(document.activeElement).toBe(start)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Study them anyway' }))
    await user.keyboard('{Enter}')
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:due')).toEqual([[[], undefined, expect.any(Number), { ignoreLimits: true }]])
    expect(screen.getByText('Beyond daily limits')).toBeTruthy()

    // Undo works in a session beyond the limits: Ctrl+Z on the next card brings the rated one back unanswered.
    await answer(user)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 2?')
    screen.getByRole('radiogroup').focus()
    await user.keyboard('{Control>}z{/Control}')
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:undo')).toEqual([['log-card-1']])
    expect(screen.queryByRole('button', { name: /Next/ })).toBeNull()
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 3')
    // Still the same session: the badge stays, and no new queue was asked for.
    expect(screen.getByText('Beyond daily limits')).toBeTruthy()
    expect(api.callsTo('study:due')).toHaveLength(1)
  })

  it('Start session stays limited, without the badge', async () => {
    const user = userEvent.setup()
    const api = setupLimits()
    await screen.findByTestId('held-back')
    await user.keyboard('{Enter}')
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:due')).toEqual([[[], undefined, expect.any(Number)]])
    expect(screen.queryByText('Beyond daily limits')).toBeNull()
  })

  it('offers nothing beyond the limits when nothing is held back', async () => {
    setupLimits(lobbyStats({ due: 12, toStudy: 12, heldBack: { new: 0, review: 0 } }))
    expect((await screen.findByTestId('lobby-counts')).textContent).toBe('12 to study today · 12 due · ~9 min')
    expect(screen.queryByTestId('held-back')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Study them anyway' })).toBeNull()
  })

  it('shows no estimate when the limits leave nothing to study today', async () => {
    setupLimits(lobbyStats({ due: 40, toStudy: 0, heldBack: { new: 0, review: 40 } }))
    expect((await screen.findByTestId('lobby-counts')).textContent).toBe('0 to study today · 40 due')
    expect(screen.getByTestId('held-back').textContent).toMatch(/^40 reviews held back by daily limits\./)
  })

  it("names the selected deck's own limit, its override or the Settings default", async () => {
    const user = userEvent.setup()
    setupLimits(lobbyStats(), [deck({ new_per_day: 5 })])
    await screen.findByTestId('held-back')
    const picker = document.querySelector<HTMLButtonElement>('.picker-button')!
    picker.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('option', { name: 'History' })
    await user.keyboard(' ')
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.getByTestId('held-back').textContent).toContain("History's daily limit (5 new cards and 300 reviews a day) applies.")
    )
  })
})

describe('Study lobby: exam countdown', () => {
  const inDays = (n: number) => {
    const d = new Date()
    d.setDate(d.getDate() + n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const setup = (decks = [deck({ exam_date: inDays(12) })]) => {
    const api = stubApi({
      'decks:list': () => decks,
      'decks:stats': () => ({}),
      'config:get': () => appConfig(),
      'study:stats': () => ({ due: 0, toStudy: 0, heldBack: { new: 0, review: 0 }, perCard: { ms: 45_000, estimated: false }, retention: { reviews: 0, share: null, autoShare: null, daily: [] }, maturity: { mature: 0, daily: [] } }),
      'study:forecast': () => undefined,
      'study:history': () => undefined
    })
    render(<Harness />)
    return { api, user: userEvent.setup() }
  }
  const choose = async (user: ReturnType<typeof userEvent.setup>, names: string[]) => {
    await screen.findByTestId('lobby-counts')
    document.querySelector<HTMLButtonElement>('.picker-button')!.focus()
    await user.keyboard('{Enter}')
    for (const name of names) {
      await user.click(await screen.findByRole('option', { name }))
    }
    await user.keyboard('{Escape}')
  }

  it('reads "Exam in 12 days" for a selected deck with an exam date, without asking for a plan', async () => {
    const { api, user } = setup()
    await choose(user, ['History'])
    expect((await screen.findByTestId('exam-countdown')).textContent).toBe('Exam in 12 days')
    expect(api.callsTo('planner:plan')).toHaveLength(0)
  })

  it('shows nothing for All decks or a deck without a date', async () => {
    const { user } = setup([deck({ id: 'a', name: 'History' }), deck({ id: 'b', name: 'Maths', exam_date: inDays(3) })])
    await screen.findByTestId('lobby-counts')
    expect(screen.queryByTestId('exam-countdown')).toBeNull()
    await choose(user, ['History'])
    await waitFor(() => expect(document.querySelector('.picker-button')!.textContent).toContain('History'))
    expect(screen.queryByTestId('exam-countdown')).toBeNull()
  })

  it('reads "Exam today" and "Exam was N days ago"', async () => {
    const { user } = setup([deck({ id: 'a', name: 'History', exam_date: inDays(0) }), deck({ id: 'b', name: 'Maths', exam_date: inDays(-3) })])
    await choose(user, ['History'])
    expect((await screen.findByTestId('exam-countdown')).textContent).toBe('Exam today')
    await choose(user, ['History', 'Maths'])
    await waitFor(() => expect(screen.getByTestId('exam-countdown').textContent).toBe('Exam was 3 days ago'))
  })

  it('names each deck by its short path when several selected decks have a date', async () => {
    const { user } = setup([
      deck({ id: 'bio', name: 'Bio' }),
      deck({ id: 'chem', name: 'Chem' }),
      deck({ id: 'a', name: 'Unit 1', parent_id: 'bio', exam_date: inDays(0) }),
      deck({ id: 'b', name: 'Unit 1', parent_id: 'chem', exam_date: inDays(1) })
    ])
    await choose(user, ['Bio / Unit 1', 'Chem / Unit 1'])
    expect((await screen.findByTestId('exam-countdown')).textContent).toBe('Bio / Unit 1: exam today · Chem / Unit 1: exam in 1 day')
  })
})

describe('Study bury and suspend the current card', () => {
  const asideStubs: ApiStubs = {
    'cards:bury': () => undefined,
    'cards:suspend': () => undefined,
    'study:undo': () => ({ due_at: '2026-01-01T00:00:00.000Z' })
  }
  const button = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) }) as HTMLButtonElement
  const progress = () => bar().getAttribute('aria-valuetext')
  const pastGuard = () => new Promise((r) => setTimeout(r, RESULT_GUARD_MS + 30))

  it('Bury on an unanswered card 2 of 5 buries it, shows card 3 and shrinks the total to 4', async () => {
    const user = userEvent.setup()
    const api = setupRetry(5, () => false, asideStubs)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    // Before answering, both sit in the session tools row beside Undo last answer.
    const tools = document.querySelector('.study-session-tools')!
    expect(tools.contains(button('Bury'))).toBe(true)
    expect(tools.contains(button('Suspend'))).toBe(true)
    await user.click(button('Bury'))
    await screen.findByText('Question 3?')
    expect(api.callsTo('cards:bury')).toEqual([[['card-2'], new Date().getTimezoneOffset()]])
    expect(progress()).toBe('Question 2 of 4')
    expect(bar().getAttribute('aria-valuemax')).toBe('4')
    expect(document.activeElement).toBe(screen.getByRole('radiogroup'))
    // Card 1 stays undoable.
    expect((screen.getByRole('button', { name: /Undo last answer/ }) as HTMLButtonElement).disabled).toBe(false)

    for (const q of ['Question 3?', 'Question 4?', 'Question 5?']) await answerAndNext(user, q)
    await screen.findByText(/Session complete · 4 cards/)
    expect(screen.getByText('Buried: 1')).toBeTruthy()
    expect(submitted(api)).toEqual(['card-1', 'card-3', 'card-4', 'card-5'])
  })

  it("suspending card 1's retry removes it, and Undo no longer offers card 1's rating", async () => {
    const user = userEvent.setup()
    const api = setupRetry(5, (id, attempt) => id === 'card-1' && attempt === 1, asideStubs)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    for (const q of ['Question 1?', 'Question 2?', 'Question 3?', 'Question 4?']) await answerAndNext(user, q)
    await screen.findByText('Question 1?')
    expect(badge()).not.toBeNull()
    expect(progress()).toBe('Question 5 of 6')
    await user.click(button('Suspend'))
    await screen.findByText('Question 5?')
    expect(api.callsTo('cards:suspend')).toEqual([[['card-1'], true]])
    // Every presentation of card 1 left the session.
    expect(progress()).toBe('Question 4 of 4')

    const undo = () => screen.getByRole('button', { name: /Undo last answer/ }) as HTMLButtonElement
    for (const q of ['Question 4?', 'Question 3?', 'Question 2?']) {
      await user.click(undo())
      await screen.findByText(q)
    }
    expect(undo().disabled).toBe(true)
    expect(api.callsTo('study:undo')).toEqual([['log-card-4-1'], ['log-card-3-1'], ['log-card-2-1']])
    expect(progress()).toBe('Question 1 of 4')

    for (const q of ['Question 2?', 'Question 3?', 'Question 4?', 'Question 5?']) await answerAndNext(user, q)
    // Card 1's first, rated presentation stays in the summary.
    await screen.findByText(/Session complete · 5 cards/)
    expect(screen.getByText(/recalled ·/).textContent).toBe('4 recalled · 1 missed')
    expect(screen.getByText('Suspended: 1')).toBeTruthy()
    // The suspended retry was never answered.
    expect(submitted(api)).toEqual(['card-1', 'card-2', 'card-3', 'card-4', 'card-2', 'card-3', 'card-4', 'card-5'])
  })

  it('on the result, → reaches Bury and Suspend after Next, and Enter suspends; the rated card stays in the summary', async () => {
    const user = userEvent.setup()
    const api = setupRetry(2, () => false, asideStubs)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await answer(user)
    const row = document.querySelector('.action-row')!
    expect(document.activeElement).toBe(button('Next'))
    expect(row.contains(button('Bury'))).toBe(true)
    // Shown in one place only: the tools row keeps Undo last answer.
    expect(screen.getAllByRole('button', { name: /^Bury/ })).toHaveLength(1)
    await pastGuard()
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(button('Bury'))
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(button('Suspend'))
    await user.keyboard('{Enter}')
    await screen.findByText('Question 2?')
    expect(api.callsTo('cards:suspend')).toEqual([[['card-1'], true]])
    expect(api.callsTo('cards:bury')).toEqual([])
    expect(progress()).toBe('Question 1 of 1')
    expect(document.activeElement).toBe(screen.getByRole('radiogroup'))
    // Card 1's rating is gone from the undo stack.
    expect((screen.getByRole('button', { name: /Undo last answer/ }) as HTMLButtonElement).disabled).toBe(true)

    await answerAndNext(user, 'Question 2?')
    await screen.findByText(/Session complete · 2 cards/)
    expect(screen.getByText(/recalled ·/).textContent).toBe('2 recalled · 0 missed')
    expect(screen.getByText('Suspended: 1')).toBeTruthy()
  })

  it('setting aside the last card left shows the summary, without the unanswered card', async () => {
    const user = userEvent.setup()
    setupRetry(1, () => false, asideStubs)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.click(button('Suspend'))
    await screen.findByText(/Session complete · 0 cards/)
    expect(screen.getByText('Suspended: 1')).toBeTruthy()
    expect(screen.queryByText(/Buried/)).toBeNull()
    expect(document.querySelector('.summary-bar')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Back/ }))
  })

  it('shows a refused bury as an alert and keeps the card', async () => {
    const user = userEvent.setup()
    setupRetry(3, () => false, {
      ...asideStubs,
      'cards:bury': () => {
        throw new Error('the card could not be buried')
      }
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.click(button('Bury'))
    expect((await screen.findByRole('alert')).textContent).toBe('the card could not be buried')
    expect(screen.getByText('Question 1?')).toBeTruthy()
    expect(progress()).toBe('Question 1 of 3')
    expect(document.activeElement).toBe(button('Bury'))
  })

  it('a Bury pressed while the answer is still being submitted does nothing, even before the screen re-renders', async () => {
    const user = userEvent.setup()
    let resolve: (v: unknown) => void = () => {}
    const api = setupRetry(2, () => false, { ...asideStubs, 'study:submit': () => new Promise((r) => (resolve = r)) })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.click(screen.getByRole('radio', { name: /1945/ }))
    const submit = screen.getByRole('button', { name: /Submit/ })
    const bury = button('Bury')
    // Both presses in one batch: Bury runs with the pre-submit render, so only the in-flight guard can stop it.
    act(() => {
      submit.click()
      bury.click()
    })
    await user.click(button('Bury'))
    expect(api.callsTo('cards:bury')).toEqual([])
    resolve({ kind: 'choice', verdict: 'correct', mark: { id: 'mark-card-1' }, log: { id: 'log-card-1', rating: 3 }, chosen: '1945', correct: '1945' })
    await screen.findByRole('button', { name: /^Next/ })
    expect(screen.getByText('Question 1?')).toBeTruthy()
    expect(api.callsTo('cards:bury')).toEqual([])
  })

  it("a refused bury's error is gone once the next card shows", async () => {
    const user = userEvent.setup()
    setupRetry(3, () => false, {
      ...asideStubs,
      'cards:bury': () => {
        throw new Error('the card could not be buried')
      }
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.click(button('Bury'))
    expect((await screen.findByRole('alert')).textContent).toBe('the card could not be buried')
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    expect(screen.queryByText('the card could not be buried')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Study undo control state and locking', () => {
  it('links the disputed-stop reason to Undo last answer and announces a refused undo', async () => {
    const user = userEvent.setup()
    setupRetry(2, () => false, {
      'study:undo': () => {
        throw new Error('this card’s deck is archived')
      }
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await answerAndNext(user, 'Question 1?')
    await user.click(screen.getByRole('button', { name: /Undo last answer/ }))
    expect((await screen.findByRole('alert')).textContent).toBe('this card’s deck is archived')
  })

  it('describes the disabled Undo last answer with the stop reason', async () => {
    const user = userEvent.setup()
    const free = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null }))
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => free.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': (cardId) => ({
        kind: 'marked',
        mark: { id: `mark-${cardId}`, results: {} },
        decision: { verdict: 'wrong', subtype: null, reason: 'No.' },
        log: { id: `log-${cardId}`, rating: 1 },
        answerKey: '1945'
      }),
      'appeals:open': () => ({ id: 'appeal-1' }),
      'appeals:get': () => ({ id: 'appeal-1', transcript: [], proposal: null, closed_at: '2026-01-01T00:00:00.000Z' }),
      'appeals:context': () => ({ card: null, mark: null }),
      'history:log': () => []
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.type(screen.getByRole('textbox'), 'x')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Dispute/ }))
    await user.click(await screen.findByRole('button', { name: /Done/ }))
    await screen.findByRole('button', { name: /Next/ })
    const undo = screen.getByRole('button', { name: /Undo last answer/ })
    const reason = document.getElementById(undo.getAttribute('aria-describedby')!)
    expect(reason?.textContent).toBe('Undo stops at a disputed answer.')
  })

  it('Next does nothing while an undo is in flight, then the undone card shows unanswered', async () => {
    const user = userEvent.setup()
    let finishUndo = () => {}
    const api = setupRetry(2, () => false, {
      'study:undo': () => new Promise((r) => (finishUndo = () => r({ due_at: '2026-01-01T00:00:00.000Z' })))
    })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await answer(user)
    await user.click(screen.getByRole('button', { name: /Undo last answer/ }))
    await waitFor(() => expect(api.callsTo('study:undo')).toHaveLength(1))
    const nextBtn = screen.getByRole('button', { name: /^Next/ })
    expect(nextBtn.getAttribute('aria-disabled')).toBe('true')
    await user.click(nextBtn)
    nextBtn.focus()
    await new Promise((r) => setTimeout(r, RESULT_GUARD_MS + 30))
    await user.keyboard('{Enter}')
    expect(screen.getByText('Question 1?')).toBeTruthy()
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 2')
    finishUndo()
    await screen.findByRole('button', { name: /Submit/ })
    expect(screen.getByText('Question 1?')).toBeTruthy()
    expect(bar().getAttribute('aria-valuenow')).toBe('0')
  })

  it('leaves Ctrl+Z unclaimed when nothing can be undone, and claims it when it undoes', async () => {
    const user = userEvent.setup()
    setupRetry(2, () => false, { 'study:undo': () => ({ due_at: '2026-01-01T00:00:00.000Z' }) })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    ;(document.activeElement as HTMLElement).blur()
    // fireEvent returns false when a handler called preventDefault.
    expect(fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })).toBe(true)
    await answerAndNext(user, 'Question 1?')
    await screen.findByText('Question 2?')
    ;(document.activeElement as HTMLElement).blur()
    expect(fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true })).toBe(false)
    await screen.findByText('Question 1?')
  })
})


describe('Study leech notice', () => {
  const base: ApiStubs = {
    'decks:list': () => [deck()],
    'decks:stats': () => ({}),
    'study:stats': () => undefined,
    'study:forecast': () => undefined,
    'study:dueNext': () => null
  }
  /** Manually marked free-text cards; rating card 1 Again makes it a leech (3 lapses), suspended when `suspend`. */
  function setupManual(opts: { suspend?: boolean } = {}) {
    const manual = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null, manual_marking: true }))
    const nav = vi.fn<(r: Route) => void>()
    const sessions: (SessionRecord | null)[] = []
    const api = stubApi({
      ...base,
      'study:due': () => manual.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': () => ({ kind: 'manual', answerKey: '1945' }),
      'study:manualRate': (cardId, grade) => ({
        id: `log-${cardId}`,
        rating: grade,
        state_after: { lapses: grade === 1 ? 3 : 2 },
        ...(cardId === 'card-1' && grade === 1 ? { becameLeech: true, ...(opts.suspend ? { leechSuspended: true } : {}) } : {})
      })
    })
    function Host() {
      const [session, setSession] = useState<SessionRecord | null>(null)
      return (
        <StudyScreen
          nav={nav}
          calibrated
          session={session}
          setSession={(s) => {
            sessions.push(s)
            setSession(s)
          }}
        />
      )
    }
    render(<Host />)
    return { api, nav, sessions }
  }
  const rateAgain = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByRole('textbox'), 'in 1918')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Again/ }))
    await screen.findByRole('button', { name: /Next/ })
  }
  const next = () => screen.getByRole('button', { name: /^Next/ })
  const fix = () => screen.getByRole('button', { name: 'Fix with assistant' })

  it('a rating that makes the card a leech shows the notice; ← from Next and Shift+Tab reach Fix with assistant', async () => {
    const user = userEvent.setup()
    setupManual()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await rateAgain(user)
    expect(screen.getByText(/This card has now lapsed 3 times — it may be badly worded\./)).toBeTruthy()
    expect(screen.queryByText(/Suspended automatically/)).toBeNull()
    const row = document.querySelector('.action-row')!
    expect(row.contains(fix())).toBe(true)
    await waitFor(() => expect(document.activeElement).toBe(next()))
    await new Promise((r) => setTimeout(r, RESULT_GUARD_MS + 30))
    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(fix())
    next().focus()
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(document.activeElement).toBe(fix())
  })

  it('no notice for a rating that does not cross, and the next card starts without one', async () => {
    const user = userEvent.setup()
    setupManual()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await rateAgain(user)
    await user.click(next())
    await screen.findByText('Question 2?')
    expect(screen.queryByText(/This card has now lapsed/)).toBeNull()
    await rateAgain(user)
    expect(screen.queryByText(/This card has now lapsed/)).toBeNull()
  })

  it('Fix with assistant ends the session with the card in its summary and opens its repair, Back to the summary', async () => {
    const user = userEvent.setup()
    const { nav, sessions } = setupManual()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await rateAgain(user)
    await user.click(fix())
    expect(nav).toHaveBeenCalledWith({ name: 'card', id: 'card-1', back: { name: 'study' }, repair: true })
    const last = sessions.at(-1)!
    expect(last.entries.map((e) => [e.cardId, e.grade])).toEqual([['card-1', 1]])
  })

  it('suspended automatically: the notice says so and offers no Suspend; the card is not retried', async () => {
    const user = userEvent.setup()
    const { api } = setupManual({ suspend: true })
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await rateAgain(user)
    expect(screen.getByText(/Suspended automatically as a leech/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Suspend/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Bury/ })).toBeTruthy()
    await user.click(next())
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuemax')).toBe('2')
    expect(api.callsTo('cards:suspend')).toEqual([])
  })

  it('a leech-suspended rating, then Bury and Undo in one session: no retry, no suspend call, undo restores card 1', async () => {
    const user = userEvent.setup()
    const manual = [1, 2, 3].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null, manual_marking: true }))
    const api = stubApi({
      ...base,
      'study:due': () => manual.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': () => ({ kind: 'manual', answerKey: '1945' }),
      'study:manualRate': (cardId, grade) => ({
        id: `log-${cardId}-${grade}`,
        rating: grade,
        state_after: { lapses: 3 },
        ...(cardId === 'card-1' && grade === 1 ? { becameLeech: true, leechSuspended: true } : {})
      }),
      'cards:bury': () => undefined,
      'cards:suspend': () => undefined,
      'study:undo': () => ({ due_at: '2026-01-01T00:00:00.000Z' })
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await rateAgain(user)
    await user.click(next())
    // Card 1 left the session as a leech: no retry, so the total stays 3.
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuemax')).toBe('3')
    await user.click(screen.getByRole('button', { name: /^Bury/ }))
    await screen.findByText('Question 3?')
    expect(bar().getAttribute('aria-valuemax')).toBe('2')
    // Undo: card 2 was buried (its undo entry went with it), so card 1's leech rating is undone.
    await user.click(screen.getByRole('button', { name: /Undo last answer/ }))
    await screen.findByText('Question 1?')
    expect(api.callsTo('study:undo')).toEqual([['log-card-1-1']])
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 2')
    expect(screen.queryByText(/This card has now lapsed/)).toBeNull()
    // Rated Good this time: no notice, and the session goes on to card 3 and ends.
    await user.type(screen.getByRole('textbox'), '1945')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Good/ }))
    expect(screen.queryByText(/This card has now lapsed/)).toBeNull()
    await user.click(next())
    await screen.findByText('Question 3?')
    await user.type(screen.getByRole('textbox'), '1945')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Good/ }))
    await user.click(next())
    await screen.findByText(/Session complete/)
    expect(api.callsTo('cards:suspend')).toEqual([])
    expect(api.callsTo('cards:bury')).toEqual([[['card-2'], new Date().getTimezoneOffset()]])
  })

  it('an appeal that makes the card a leech and suspends it shows the notice, and the card is not retried', async () => {
    const user = userEvent.setup()
    const free = [1, 2].map((n) => mcqCard({ id: `card-${n}`, question: `Question ${n}?`, kind: 'free', mcq: null }))
    let closed: string | null = null
    const api = stubApi({
      ...base,
      'study:due': () => free.map((card) => ({ card, due_at: '2026-01-01T00:00:00.000Z' })),
      'study:submit': (cardId) => ({
        kind: 'marked',
        mark: { id: `mark-${cardId}`, results: {} },
        decision: { verdict: 'correct', subtype: null, reason: '' },
        log: { id: `log-${cardId}`, rating: 3, state_after: { lapses: 2 } },
        answerKey: '1945'
      }),
      'appeals:open': () => ({ id: 'appeal-1' }),
      'appeals:get': () => ({ id: 'appeal-1', transcript: [], proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Not quite.' }, closed_at: closed }),
      'appeals:context': () => ({ card: null, mark: null }),
      'appeals:confirm': () => {
        closed = '2026-01-01T00:00:00.000Z'
        return {
          appeal: { id: 'appeal-1', transcript: [], proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Not quite.' }, closed_at: closed },
          becameLeech: true,
          leechSuspended: true
        }
      },
      'history:log': (cardId) => [{ mark_id: `mark-${cardId}`, superseded_by: null, rating: 1 }],
      'cards:get': (id) => ({ ...free[0], id, lapses: 3, suspended: 'leech' })
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await user.type(screen.getByRole('textbox'), '1945')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await user.click(await screen.findByRole('button', { name: /Dispute/ }))
    await user.click(await screen.findByRole('button', { name: /^Confirm/ }))
    await user.click(await screen.findByRole('button', { name: /Done/ }))
    expect(await screen.findByText(/This card has now lapsed 3 times/)).toBeTruthy()
    expect(screen.getByText(/Suspended automatically as a leech/)).toBeTruthy()
    await user.click(next())
    await screen.findByText('Question 2?')
    // Rated Again by the appeal, but suspended as a leech: no retry.
    expect(bar().getAttribute('aria-valuemax')).toBe('2')
    expect(api.callsTo('cards:get')).toEqual([['card-1']])
  })
})

describe('Study formatted card text', () => {
  const start = (card: Card) => {
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:history': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => [{ card, due_at: '2026-01-01T00:00:00.000Z' }],
      'study:submit': (cardId) => ({
        kind: 'marked',
        mark: { id: `mark-${cardId}`, results: {} },
        decision: { verdict: 'correct', subtype: null, reason: 'Right.' },
        log: { id: `log-${cardId}`, rating: 3 },
        answerKey: card.answer
      })
    })
    render(<Harness />)
  }
  const question = () => document.querySelector('.panel .question') as HTMLElement

  it('draws the question formatted, with a fraction as maths and HTML as text', async () => {
    const user = userEvent.setup()
    start(mcqCard({ id: 'card-f', kind: 'free', mcq: null, question: 'Simplify **this** $\\frac{a}{b}$ <img src=x onerror=alert(1)>', answer: '- one\n- two' }))
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await waitFor(() => expect(question()).toBeTruthy())
    expect(question().querySelector('strong')?.textContent).toBe('this')
    expect(question().querySelector('.katex .mfrac')).toBeTruthy()
    expect(question().querySelectorAll('img')).toHaveLength(0)
    expect(question().textContent).toContain('<img src=x onerror=alert(1)>')
    expect(question().textContent).not.toContain('**')
    await user.type(screen.getByPlaceholderText(/Answer from memory/), 'one two')
    await user.click(screen.getByRole('button', { name: /Submit/ }))
    await screen.findByRole('button', { name: /Next/ })
    expect([...document.querySelectorAll('.answer-text li')].map((li) => li.textContent)).toEqual(['one', 'two'])
  })
})

describe('Study End session', () => {
  it('ends after the rated cards with the summary, leaving the unanswered card unrated', async () => {
    const user = userEvent.setup()
    const api = setup()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await answer(user)
    await user.click(screen.getByRole('button', { name: /^Next/ }))
    await screen.findByText('Question 2?')
    const end = screen.getByRole('button', { name: /^End session/ })
    expect(end.textContent).toBe('End sessionEsc')
    await user.click(end)
    expect(await screen.findByText(/Session complete · 1 card\b/)).toBeTruthy()
    // Only card 1 was submitted; card 2 got no rating.
    expect(api.callsTo('study:submit').map((c) => c[0])).toEqual(['card-1'])
  })

  it('counts a rated card on screen, and Esc ends the session too', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    await answer(user)
    await user.keyboard('{Escape}')
    expect(await screen.findByText(/Session complete · 1 card\b/)).toBeTruthy()
  })

  it('Esc is left to the answer box while it holds typed text', async () => {
    const user = userEvent.setup()
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'study:stats': () => undefined,
      'study:forecast': () => undefined,
      'study:history': () => undefined,
      'study:dueNext': () => null,
      'study:due': () => [{ card: mcqCard({ id: 'free-1', kind: 'free', mcq: null, question: 'Free?' }), due_at: '2026-01-01T00:00:00.000Z' }]
    })
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    const box = await screen.findByRole('textbox')
    await user.type(box, 'half an answer')
    await user.keyboard('{Escape}')
    expect(screen.queryByText(/Session complete/)).toBeNull()
    expect((box as HTMLTextAreaElement).value).toBe('half an answer')
    await user.clear(box)
    await user.keyboard('{Escape}')
    expect(await screen.findByText(/Session complete · 0 cards/)).toBeTruthy()
  })
})
