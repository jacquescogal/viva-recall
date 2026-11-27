import { StrictMode, useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AppealRow, Card, NoteDetail, ReviewLogRow } from '@shared/types'
import type { Route } from '../App'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { deck, mcqCard, reworkTurn, unclearDecline } from '../testing/fixtures'
import { clozeCards, clozePassage } from '@shared/cloze'
import { CardDetail } from './CardDetail'

const reworkHeading = () => screen.queryByRole('heading', { name: 'Fix with assistant' })

describe('CardDetail question rework pane', () => {
  it('closes when the question is edited', async () => {
    const api = stubApi({
      'cards:get': () => mcqCard(),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'mcq:generateOptions': () => unclearDecline(),
      'repair:reworkQuestion': () => reworkTurn()
    })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )

    // Leave a row empty so Generate is offered, then let it decline the question as unclear.
    await user.click(await screen.findByRole('button', { name: 'Add option' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Fix with assistant' }))
    expect(await screen.findByText('Which war do you mean?')).toBeTruthy()
    expect(reworkHeading()).toBeTruthy()
    expect(api.callsTo('repair:reworkQuestion')[0]?.[0]).toMatchObject({ question: 'When did it end?', reason: 'It is not clear which war the question means' })

    await user.type(screen.getByLabelText('Question'), ' (the war)')
    expect(reworkHeading()).toBeNull()
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('When did it end? (the war)')
  })
})

describe('CardDetail while a fix is processed', () => {
  const mountCard = (over: Partial<Card>) => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null, status: 'needs_attention', status_reason: 'Hard to mark', ...over }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )
  }

  it('shows "Fixing…" and no needs-attention notice', async () => {
    mountCard({ fixing: 'fixing', fixing_since: '2026-01-01T00:00:00.000Z' })
    expect(await screen.findByText('Fixing…')).toBeTruthy()
    expect(screen.queryByText('needs attention')).toBeNull()
    expect(screen.queryByText(/Hard to mark/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
  })

  it('shows "Regenerating…" for a regenerate fix', async () => {
    mountCard({ status: 'generating', status_reason: null, fixing: 'regenerating', fixing_since: '2026-01-01T00:00:00.000Z' })
    expect(await screen.findByText('Regenerating…')).toBeTruthy()
  })

  it('offers the fix again once the card needs attention', async () => {
    mountCard({ status_reason: "Fix didn't finish" })
    expect(await screen.findByRole('button', { name: 'Fix with assistant' })).toBeTruthy()
    expect(screen.getByText('needs attention')).toBeTruthy()
    expect(screen.getByText(/Fix didn't finish/)).toBeTruthy()
  })

  it('shows why a ready card is self-marked, with no fix offered', async () => {
    mountCard({ status: 'ready', manual_marking: true, status_reason: 'This answer is an image, so you mark it yourself' })
    expect(await screen.findByText('This answer is an image, so you mark it yourself')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
  })
})

describe('CardDetail appeals tab', () => {
  const appeal = (over: Partial<AppealRow>): AppealRow => ({
    id: 'a',
    mark_id: null,
    exam_id: null,
    exam_position: null,
    transcript: [],
    proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' },
    fix_type: 'learner_wrong',
    final_verdict: 'wrong',
    old_check_set_id: 'cs',
    new_check_set_id: null,
    created_at: '2026-11-26T10:00:00.000Z',
    closed_at: '2026-11-26T10:05:00.000Z',
    ...over
  })

  it('labels each appeal by where the disputed answer was given', async () => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [
        appeal({ id: 'study', mark_id: 'm', proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'From study' } }),
        appeal({ id: 'exam', exam_id: 'e', exam_position: 0, proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'From an exam' } })
      ]
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="appeals" />)
    expect(await screen.findByRole('columnheader', { name: 'Source' })).toBeTruthy()
    const row = (text: string) => screen.getByText(text).closest('tr')!
    expect(await screen.findByText('From study')).toBeTruthy()
    expect(within(row('From study')).getByText('Study')).toBeTruthy()
    expect(within(row('From an exam')).getByText('Exam')).toBeTruthy()
  })
})

describe('CardDetail review log', () => {
  const entry = (over: Partial<ReviewLogRow>): ReviewLogRow => ({
    id: 'l',
    card_id: 'card-1',
    mark_id: null,
    rating: 3,
    source: 'manual',
    state_before: { due: '2026-11-26T10:00:00.000Z' },
    state_after: { due: '2026-11-29T10:00:00.000Z' },
    reviewed_at: '2026-11-26T10:00:00.000Z',
    superseded_by: null,
    answer_ms: null,
    undone_at: null,
    ...over
  })

  it('labels undone entries Undone', async () => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:marks': () => [],
      'history:log': () => [
        entry({ id: 'kept', rating: 1 }),
        entry({ id: 'undone', rating: 4, reviewed_at: '2026-11-27T10:00:00.000Z', undone_at: '2026-11-27T10:01:00.000Z' })
      ]
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="history" />)
    const undone = (await screen.findByText('Easy')).closest('tr')!
    expect(within(undone).getByText('Undone')).toBeTruthy()
    expect(within(screen.getByText('Again').closest('tr')!).queryByText('Undone')).toBeNull()
    // Set apart from the rating, and no due date for an undone entry.
    expect((within(undone).getByText('Undone') as HTMLElement).style.marginLeft).toBe('6px')
    expect(undone.querySelectorAll('td')[3].textContent).toBe('—')
    expect(screen.getByText('Again').closest('tr')!.querySelectorAll('td')[3].textContent).not.toBe('—')
  })
})

describe('CardDetail from the keyboard', () => {
  const freeCard = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, ...over })
  const mount = (over: Parameters<typeof stubApi>[0] = {}, props: { initialTab?: string; nav?: ReturnType<typeof vi.fn> } = {}) => {
    const api = stubApi({
      'cards:get': () => freeCard(),
      'checks:versions': () => [],
      'decks:list': () => [deck(), deck({ id: 'deck-2', name: 'Maths' })],
      'decks:stats': () => ({}),
      'history:appeals': () => [],
      'history:marks': () => [],
      'history:log': () => [],
      'checks:bank': () => [],
      ...over
    })
    const nav = props.nav ?? vi.fn()
    const view = render(
      <StrictMode>
        <CardDetail id="card-1" nav={nav} cardsVersion={0} initialTab={props.initialTab} />
      </StrictMode>
    )
    return { api, nav, view, user: userEvent.setup() }
  }

  it('is an ARIA tab list: ← / → and Home / End select and focus, one Tab stop', async () => {
    const { user } = mount()
    const checks = await screen.findByRole('tab', { name: 'Checks' })
    expect(screen.getByRole('tablist')).toBeTruthy()
    expect(checks.getAttribute('aria-selected')).toBe('true')
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toEqual([checks])
    checks.focus()

    await user.keyboard('{ArrowRight}')
    const run = screen.getByRole('tab', { name: 'Run checks' })
    expect(document.activeElement).toBe(run)
    expect(run.getAttribute('aria-selected')).toBe('true')
    expect(run.tabIndex).toBe(0)
    expect(checks.tabIndex).toBe(-1)
    expect(screen.getByRole('tabpanel', { name: 'Run checks' })).toBeTruthy()
    expect(screen.getByPlaceholderText('Type a sample answer…')).toBeTruthy()

    await user.keyboard('{End}')
    const appeals = screen.getByRole('tab', { name: 'Appeals' })
    expect(document.activeElement).toBe(appeals)
    expect(appeals.getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('No appeals.')).toBeTruthy()

    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(checks)
    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(appeals)
    await user.keyboard('{Home}')
    expect(document.activeElement).toBe(checks)
    expect(screen.getByText('No checks yet.')).toBeTruthy()
  })

  it('moves focus into the move panel and back to Move on Esc', async () => {
    const { user } = mount()
    const move = await screen.findByRole('button', { name: 'Move to…' })
    move.focus()
    await user.keyboard('{Enter}')
    const search = await screen.findByPlaceholderText('Search decks…')
    expect(document.activeElement).toBe(search)
    expect((move as HTMLButtonElement).disabled).toBe(false)
    expect(move.getAttribute('aria-expanded')).toBe('true')

    await user.keyboard('{Escape}')
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(document.activeElement).toBe(move)

    // Esc on the panel's deck button (list closed) closes it too; so does Cancel, and a second press of Move.
    await user.keyboard('{Enter}')
    await screen.findByPlaceholderText('Search decks…')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(document.activeElement).toBe(move)
    await user.click(move)
    expect(screen.getByText('Move this card to')).toBeTruthy()
    await user.click(move)
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(move.getAttribute('aria-expanded')).toBe('false')
  })

  it('returns focus to Move after moving the card', async () => {
    const { api, user } = mount({ 'cards:move': () => undefined })
    const move = await screen.findByRole('button', { name: 'Move to…' })
    move.focus()
    await user.keyboard('{Enter}')
    await screen.findByPlaceholderText('Search decks…')
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:move')).toEqual([[['card-1'], 'deck-2']])
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(document.activeElement).toBe(move)
  })

  it('puts the delete confirmation in order: Cancel, then Delete card; Esc goes back to Delete', async () => {
    const { user } = mount()
    const del = await screen.findByRole('button', { name: 'Delete' })
    del.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete card' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Delete card' })).toBeNull()
    expect(document.activeElement).toBe(del)
  })

  it('keeps focus on the duplicate deck button after choosing a deck, with Duplicate next', async () => {
    const { user } = mount()
    const dup = await screen.findByRole('button', { name: 'Duplicate' })
    dup.focus()
    await user.keyboard('{Enter}')
    const pick = screen.getByRole('button', { name: /History/ })
    expect(document.activeElement).toBe(pick)
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByPlaceholderText('Search decks…'))
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(document.activeElement?.classList.contains('picker-button')).toBe(true))
    expect(document.activeElement?.textContent).toMatch(/Maths/)
    await user.tab()
    expect(document.activeElement?.textContent).toBe('Duplicate')
    expect((document.activeElement as HTMLButtonElement).type).toBe('submit')
    // Esc in the list also leaves focus on the deck button; Esc there closes the panel, back on Duplicate.
    await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(document.activeElement?.classList.contains('picker-button')).toBe(true))
    await user.keyboard('{Escape}')
    expect(screen.queryByText('Duplicate into')).toBeNull()
    expect(document.activeElement).toBe(dup)
  })

  it('opens the repair assistant with focus in its reply box; Esc closes it and focus returns', async () => {
    const { user } = mount({
      'cards:get': () => freeCard({ status: 'needs_attention', status_reason: 'Hard to mark' }),
      'repair:open': () => ({ id: 's', card_id: 'card-1', check_set_id: null, transcript: [{ role: 'assistant', content: 'The answer is vague.' }], options: null, applied_action: null, created_at: '', closed_at: null })
    })
    const fix = await screen.findByRole('button', { name: 'Fix with assistant' })
    fix.focus()
    await user.keyboard('{Enter}')
    const box = await screen.findByPlaceholderText('Ask a question or describe what you want…')
    await waitFor(() => expect(document.activeElement).toBe(box))
    expect((fix as HTMLButtonElement).disabled).toBe(false)

    // Pressing the opener again goes back into the chat.
    fix.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(box)

    await user.keyboard('{Escape}')
    expect(reworkHeading()).toBeNull()
    expect(document.activeElement).toBe(fix)
  })

  const appealRow = (id: string, closed: boolean) => ({
    id,
    mark_id: `mark-${id}`,
    exam_id: null,
    exam_position: null,
    transcript: [],
    proposal: null,
    fix_type: null,
    final_verdict: null,
    old_check_set_id: 'cs',
    new_check_set_id: null,
    created_at: '2026-11-26T10:00:00.000Z',
    closed_at: closed ? '2026-11-26T11:05:00.000Z' : null
  })
  /**
   * The app's routing in small, starting on `start`: card routes show the card page, an appeal route a Close button
   * that goes to its back route (as the appeal screen does), and any other route its JSON.
   */
  const routed = (start: Route, over: Parameters<typeof stubApi>[0] = {}) => {
    stubApi({
      'cards:get': () => freeCard(),
      'checks:versions': () => [{ id: 'cs', version: 1 }],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [appealRow('a1', false), appealRow('a2', true)],
      'history:marks': () => [],
      'history:log': () => [],
      'checks:bank': () => [],
      ...over
    })
    function Routed() {
      const [route, setRoute] = useState<Route>(start)
      if (route.name === 'card') {
        return <CardDetail id={route.id} initialTab={route.tab} back={route.back} focusRow={route.focusRow} nav={setRoute} cardsVersion={0} />
      }
      if (route.name === 'appeal') return <button onClick={() => setRoute(route.back)}>Close appeal</button>
      return <output>{JSON.stringify(route)}</output>
    }
    render(
      <StrictMode>
        <Routed />
      </StrictMode>
    )
    return userEvent.setup()
  }

  it('returns from an appeal to the Appeals tab with focus on its button, then ← Library goes back to the row', async () => {
    const user = routed({ name: 'card', id: 'card-1', back: { name: 'library', focusCard: 'card-1' } })
    await user.click(await screen.findByRole('tab', { name: 'Appeals' }))
    ;(await screen.findByRole('button', { name: 'Transcript' })).focus()
    await user.keyboard('{Enter}')
    screen.getByRole('button', { name: 'Close appeal' }).focus()
    await user.keyboard('{Enter}')

    const transcript = await screen.findByRole('button', { name: 'Transcript' })
    await waitFor(() => expect(document.activeElement).toBe(transcript))
    expect(screen.getByRole('tab', { name: 'Appeals' }).getAttribute('aria-selected')).toBe('true')
    // The card page's own Back survived the appeal.
    await user.click(screen.getByRole('button', { name: '← Library' }))
    expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({ name: 'library', focusCard: 'card-1' })
  })

  it('returns from a Dispute to Mark history with focus on that mark, and still offers Session summary', async () => {
    const marks = () => [
      { id: 'm1', created_at: '2026-11-26T10:00:00.000Z', learner_answer: 'A', verdict: 'wrong', subtype: null, results: {}, check_set_id: 'cs' },
      { id: 'm2', created_at: '2026-11-26T11:00:00.000Z', learner_answer: 'B', verdict: 'wrong', subtype: null, results: {}, check_set_id: 'cs' }
    ]
    const user = routed({ name: 'card', id: 'card-1', back: { name: 'study', focusMissed: 0 } }, { 'history:marks': marks, 'appeals:open': () => ({ id: 'a9' }) })
    await user.click(await screen.findByRole('tab', { name: 'Mark history' }))
    const disputes = await screen.findAllByRole('button', { name: 'Dispute' })
    disputes[1].focus()
    await user.keyboard('{Enter}')
    ;(await screen.findByRole('button', { name: 'Close appeal' })).focus()
    await user.keyboard('{Enter}')

    await screen.findAllByRole('button', { name: 'Dispute' })
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Dispute' })[1]))
    await user.click(screen.getByRole('button', { name: '← Session summary' }))
    expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({ name: 'study', focusMissed: 0 })
  })

  it('focuses an appeal row only once, and only on the tab the route named', async () => {
    const user = routed({ name: 'card', id: 'card-1', tab: 'history', focusRow: 'a1' })
    await screen.findByRole('tab', { name: 'Mark history' })
    await settle()
    // The row is not on Mark history: nothing is focused there, and opening Appeals later doesn't jump to it.
    expect(document.activeElement).toBe(document.body)
    await user.click(screen.getByRole('tab', { name: 'Appeals' }))
    await screen.findByRole('button', { name: 'Continue' })
    await settle()
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Appeals' }))
  })

  it('uses the Write cards Enter keys on Edit card', async () => {
    const { api, user } = mount({ 'cards:editText': () => undefined }, { initialTab: 'edit' })
    const q = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
    const a = screen.getByLabelText('Answer') as HTMLTextAreaElement
    // Unchanged: Enter in Answer saves nothing.
    a.focus()
    a.setSelectionRange(a.value.length, a.value.length)
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toHaveLength(0)
    await user.keyboard('{Shift>}{Enter}{/Shift}more')
    expect(a.value).toBe('1945\nmore')
    expect(api.callsTo('cards:editText')).toHaveLength(0)
    q.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(a)
    expect(q.value).toBe('When did it end?')
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toEqual([['card-1', 'When did it end?', '1945\nmore', true]])
    // Esc does nothing here: the form and its text stay.
    await user.keyboard('{Escape}')
    expect(screen.getByLabelText('Answer')).toBeTruthy()
  })

  it('moves from the multiple-choice question to the first option on Enter', async () => {
    const { user } = mount({ 'cards:get': () => mcqCard() })
    const q = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
    q.focus()
    await user.keyboard('{Enter}')
    expect(q.value).toBe('When did it end?')
    expect((document.activeElement as HTMLInputElement).value).toBe('1945')
  })
})

describe('CardDetail suspend and bury', () => {
  /** A ready card whose state follows the suspend and bury calls, like the main process. */
  function mountCard(over: Partial<Card> = {}) {
    let current = mcqCard(over)
    const api = stubApi({
      'cards:get': () => current,
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:suspend': (_ids, on) => void (current = { ...current, suspended: on ? 'user' : null }),
      'cards:bury': () => void (current = { ...current, buried_until: new Date(Date.now() + 3_600_000).toISOString() }),
      'cards:unbury': () => void (current = { ...current, buried_until: null })
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }

  it('Suspend suspends the card, shows the badge and reads Unsuspend with focus kept on it', async () => {
    const { api, user } = mountCard()
    const button = await screen.findByRole('button', { name: 'Suspend' })
    expect(screen.queryByText('Suspended')).toBeNull()
    button.focus()
    await user.keyboard('{Enter}')
    expect(api.callsTo('cards:suspend')).toEqual([[['card-1'], true]])
    await waitFor(() => expect(button.textContent).toBe('Unsuspend'))
    expect(document.activeElement).toBe(button)
    expect(screen.getByText('Suspended', { selector: '.badge' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Card suspended')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(button.textContent).toBe('Suspend'))
    expect(api.callsTo('cards:suspend')[1]).toEqual([['card-1'], false])
    expect(document.activeElement).toBe(button)
    expect(screen.queryByText('Suspended', { selector: '.badge' })).toBeNull()
  })

  it('Bury until tomorrow buries the card in the local time zone; Unbury ends it, focus kept', async () => {
    const { api, user } = mountCard()
    const button = await screen.findByRole('button', { name: 'Bury until tomorrow' })
    button.focus()
    await user.keyboard('{Enter}')
    expect(api.callsTo('cards:bury')).toEqual([[['card-1'], new Date().getTimezoneOffset()]])
    await waitFor(() => expect(button.textContent).toBe('Unbury'))
    expect(document.activeElement).toBe(button)
    expect(screen.getByText(/^Buried until /)).toBeTruthy()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(button.textContent).toBe('Bury until tomorrow'))
    expect(api.callsTo('cards:unbury')).toEqual([[['card-1']]])
    expect(screen.queryByText(/^Buried until /)).toBeNull()
  })

  it('shows "Suspended (leech)" for a leech and no badge for an ended burial', async () => {
    mountCard({ suspended: 'leech', buried_until: new Date(Date.now() - 86_400_000).toISOString() })
    expect(await screen.findByText('Suspended (leech)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unsuspend' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bury until tomorrow' })).toBeTruthy()
    expect(screen.queryByText(/^Buried until /)).toBeNull()
  })
})

describe('CardDetail leech notice', () => {
  const freeCard = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, ...over })
  const session = { id: 's', card_id: 'card-1', check_set_id: null, transcript: [{ role: 'assistant', content: 'The wording is vague.' }], options: null, applied_action: null, created_at: '', closed_at: null }
  const mount = (card: Card, props: { openRepair?: boolean; leechThreshold?: number } = {}) => {
    const api = stubApi({
      'cards:get': () => card,
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [],
      'history:marks': () => [],
      'history:log': () => [],
      'checks:bank': () => [],
      'repair:open': () => session
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} {...props} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const box = () => screen.findByPlaceholderText('Ask a question or describe what you want…')

  it('a leech says how many times it lapsed; Fix with assistant opens the repair pane like the flagged-card button', async () => {
    const { api, user } = mount(freeCard({ lapses: 9 }), { leechThreshold: 8 })
    expect(await screen.findByText(/This card has lapsed 9 times — it may be badly worded\./)).toBeTruthy()
    expect(screen.queryByText(/Suspended as a leech/)).toBeNull()
    const fix = screen.getByRole('button', { name: 'Fix with assistant' })
    fix.focus()
    await user.keyboard('{Enter}')
    await waitFor(async () => expect(document.activeElement).toBe(await box()))
    expect(api.callsTo('repair:open')[0]).toEqual(['card-1'])
    expect(screen.getByRole('heading', { name: 'Fix with assistant' })).toBeTruthy()
    expect(fix.getAttribute('aria-expanded')).toBe('true')
    // Pressing it again goes back into the chat; Esc closes the chat with focus back on it.
    fix.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(await box())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: 'Fix with assistant' })).toBeNull()
    expect(document.activeElement).toBe(fix)
  })

  it('says when the card is suspended as a leech', async () => {
    mount(freeCard({ lapses: 8, suspended: 'leech' }), { leechThreshold: 8 })
    expect(await screen.findByText(/Suspended as a leech/)).toBeTruthy()
  })

  it('shows no notice below the threshold', async () => {
    mount(freeCard({ lapses: 7 }), { leechThreshold: 8 })
    await screen.findByRole('button', { name: 'Suspend' })
    expect(screen.queryByText(/This card has lapsed/)).toBeNull()
  })

  it('shows no notice while a fix is processed', async () => {
    mount(freeCard({ lapses: 9, fixing: 'fixing' }), { leechThreshold: 8 })
    await screen.findByRole('button', { name: 'Suspend' })
    expect(screen.queryByText(/This card has lapsed/)).toBeNull()
  })

  it('a multiple-choice leech offers Edit options, which selects the Options tab', async () => {
    const { user } = mount(mcqCard({ lapses: 9 }), { leechThreshold: 8 })
    await user.click(await screen.findByRole('button', { name: 'Edit options' }))
    expect(screen.getByRole('tab', { name: 'Options' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
  })

  it('opened from Study (openRepair): the repair pane is open with focus in its reply box; Esc goes to the notice button', async () => {
    const { user } = mount(freeCard({ lapses: 9 }), { leechThreshold: 8, openRepair: true })
    const reply = await box()
    await waitFor(() => expect(document.activeElement).toBe(reply))
    await user.keyboard('{Escape}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fix with assistant' }))
  })

  describe('another card opened on the same screen brings its own openRepair', () => {
    // Card A loads only when `loadA` is called; card B loads at once. Both are free-text leeches.
    const twoCards = () => {
      let loadA = () => {}
      const a = new Promise<void>((resolve) => (loadA = resolve))
      const api = stubApi({
        'cards:get': async (id: unknown) => {
          if (id === 'card-a') await a
          return freeCard({ id: id as string, lapses: 9 })
        },
        'checks:versions': () => [],
        'decks:list': () => [deck()],
        'decks:stats': () => ({}),
        'history:appeals': () => [],
        'history:marks': () => [],
        'history:log': () => [],
        'checks:bank': () => [],
        'repair:open': () => session
      })
      const view = (id: string, openRepair?: boolean) => (
        <StrictMode>
          <CardDetail id={id} nav={vi.fn()} cardsVersion={0} leechThreshold={8} openRepair={openRepair} />
        </StrictMode>
      )
      return { api, loadA: () => loadA(), view }
    }

    it('A opened with openRepair, left before it loaded for B without: B does not open repair', async () => {
      const { api, loadA, view } = twoCards()
      const { rerender } = render(view('card-a', true))
      rerender(view('card-b'))
      await screen.findByRole('button', { name: 'Fix with assistant' })
      loadA()
      await settle()
      expect(reworkHeading()).toBeNull()
      expect(api.callsTo('repair:open')).toEqual([])
    })

    it('A opened with openRepair (consumed), then B opened with openRepair: B opens repair', async () => {
      const { api, loadA, view } = twoCards()
      loadA()
      const { rerender } = render(view('card-a', true))
      await box()
      await waitFor(() => expect(api.callsTo('repair:open').at(-1)).toEqual(['card-a']))
      rerender(view('card-b', true))
      await waitFor(() => expect(api.callsTo('repair:open').at(-1)).toEqual(['card-b']))
      expect(await box()).toBeTruthy()
    })
  })
})

describe('CardDetail notes and tags', () => {
  const free = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, question: 'Mitochondria', answer: 'Powerhouse of the cell', ...over })

  /** A fake main process for one card that may become, or already is, ord 0 of a reverse note with card-2. */
  function fakeMain(opts: { reverse?: boolean; cloze?: boolean; kind?: 'mcq' } = {}) {
    const fields = { front: 'Mitochondria', back: 'Powerhouse of the cell' }
    const tags = new Map<string, string[]>([
      ['card-1', []],
      ['card-2', []]
    ])
    let inNote = !!opts.reverse
    const note = (): NoteDetail => ({
      id: 'note-1',
      kind: opts.cloze ? 'cloze' : 'reverse',
      fields: opts.cloze ? { text: '{{c1::A}} {{c2::B}} {{c3::C}}', extra: '' } : { ...fields },
      created_at: '',
      updated_at: '',
      cards: (opts.cloze
        ? [
            { id: 'card-1', ord: 1 },
            { id: 'card-2', ord: 2 },
            { id: 'card-3', ord: 3 }
          ]
        : [
            { id: 'card-1', ord: 0 },
            { id: 'card-2', ord: 1 }
          ]
      ).map((c) => ({ ...c, tags: tags.get(c.id) ?? [] }))
    })
    const card = (id: string): Card => {
      if (opts.kind === 'mcq') return mcqCard()
      const ord = id === 'card-1' ? 0 : 1
      if (!inNote && !opts.cloze) return free({ id, tags: tags.get(id) ?? [] })
      const [q, a] = ord === 0 ? [fields.front, fields.back] : [fields.back, fields.front]
      return free({ id, question: q, answer: a, tags: tags.get(id) ?? [], note: { id: 'note-1', kind: opts.cloze ? 'cloze' : 'reverse', ord: opts.cloze ? Number(id.slice(-1)) : ord } })
    }
    const api = stubApi({
      'cards:get': (id) => card(id),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:getNote': () => note(),
      'cards:setTags': (ids, list) => ids.forEach((id) => tags.set(id, [...list].sort())),
      'cards:addReverse': () => {
        inNote = true
        return [card('card-1'), card('card-2')]
      },
      'cards:editNote': (_id, f) => {
        Object.assign(fields, f)
        return note()
      }
    })
    return { api, tags, fields }
  }

  /** Renders the card page inside a tiny router, so related links and Back really navigate. */
  function Router({ initial }: { initial: Route }) {
    const [route, setRoute] = useState<Route>(initial)
    if (route.name !== 'card') return <p>At {route.name}</p>
    return <CardDetail id={route.id} back={route.back} nav={setRoute} cardsVersion={0} initialTab={route.tab} />
  }

  const tabUntil = async (user: ReturnType<typeof userEvent.setup>, pred: (el: Element | null) => boolean) => {
    for (let n = 0; n < 40 && !pred(document.activeElement); n++) await user.tab()
    expect(pred(document.activeElement)).toBe(true)
  }

  it('saves typed tags on Enter on the card and its reverse, and shows them', async () => {
    const { api, tags } = fakeMain({ reverse: true })
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const field = (await screen.findByLabelText('Tags')) as HTMLInputElement
    await user.click(field)
    await user.keyboard('bio ch-4{Enter}')
    await waitFor(() => expect(api.callsTo('cards:setTags')).toEqual([[['card-1', 'card-2'], ['bio', 'ch-4']]]))
    expect(tags.get('card-1')).toEqual(['bio', 'ch-4'])
    expect(tags.get('card-2')).toEqual(['bio', 'ch-4'])
    await waitFor(() => expect(screen.getByRole('status', { name: '' }).textContent).toContain('Tags saved'))
    expect(field.value).toBe('bio ch-4')
    expect(document.activeElement).toBe(field)
    // Leaving the field afterwards saves nothing more.
    await user.tab()
    expect(api.callsTo('cards:setTags')).toHaveLength(1)
  })

  it('saves on leaving the field, and shows a broken rule without saving', async () => {
    const { api } = fakeMain()
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const field = await screen.findByLabelText('Tags')
    await user.click(field)
    await user.keyboard('formula')
    await user.tab()
    await waitFor(() => expect(api.callsTo('cards:setTags')).toEqual([[['card-1'], ['formula']]]))
    await user.click(field)
    await user.keyboard(` ${'x'.repeat(41)}{Enter}`)
    expect(await screen.findByText(/at most 40 characters/)).toBeTruthy()
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(api.callsTo('cards:setTags')).toHaveLength(1)
  })

  it('saves tags typed while a save is in flight once it finishes, keeping them in the field', async () => {
    const { tags } = fakeMain()
    let release: () => void = () => {}
    const first = new Promise<void>((r) => (release = r))
    let n = 0
    const setTags: unknown[] = []
    stubApi({
      'cards:get': (id) => mcqCard({ kind: 'free', mcq: null, id, question: 'Mitochondria', tags: tags.get(id) ?? [] }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:setTags': async (ids, list) => {
        setTags.push([ids, list])
        if (n++ === 0) await first
        ids.forEach((id) => tags.set(id, [...list]))
      }
    })
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const field = (await screen.findByLabelText('Tags')) as HTMLInputElement
    await user.click(field)
    await user.keyboard('bio{Enter}')
    await waitFor(() => expect(setTags).toHaveLength(1))
    await user.keyboard(' ch-4{Enter}')
    expect(field.value).toBe('bio ch-4')
    release()
    await waitFor(() => expect(setTags).toEqual([[['card-1'], ['bio']], [['card-1'], ['bio', 'ch-4']]]))
    await waitFor(() => expect(tags.get('card-1')).toEqual(['bio', 'ch-4']))
    await settle()
    expect(field.value).toBe('bio ch-4')
  })

  it('says when the related cards have other tags', async () => {
    const { tags } = fakeMain({ reverse: true })
    tags.set('card-2', ['other'])
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const note = /The related cards have other tags: saving gives every card in the note this card’s tags/
    expect(await screen.findByText(note)).toBeTruthy()
    await user.click(screen.getByLabelText('Tags'))
    await user.keyboard('bio{Enter}')
    await waitFor(() => expect(screen.queryByText(note)).toBeNull())
    expect(screen.getByText(/Enter saves them on this card and its related cards/)).toBeTruthy()
  })

  it('opens the reverse card from its link with the keyboard, keeping Back', async () => {
    fakeMain({ reverse: true })
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', back: { name: 'study' } }} />)
    await screen.findByRole('heading', { name: 'Mitochondria' })
    const link = await screen.findByRole('button', { name: 'Reverse: Powerhouse of the cell' })
    expect(screen.getByText('Related cards')).toBeTruthy()
    await tabUntil(user, (el) => el === link)
    await user.keyboard('{Enter}')
    const heading = await screen.findByRole('heading', { name: 'Powerhouse of the cell' })
    expect(await screen.findByRole('button', { name: 'Reverse: Mitochondria' })).toBeTruthy()
    // The link pressed is gone with the page it was on: focus lands on the new card's heading.
    await waitFor(() => expect(document.activeElement).toBe(heading))
    await user.click(screen.getByRole('button', { name: '← Session summary' }))
    expect(screen.getByText('At study')).toBeTruthy()
  })

  it('labels cloze siblings by gap', async () => {
    fakeMain({ cloze: true })
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    expect(await screen.findByRole('button', { name: 'gap 2' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'gap 3' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'gap 1' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add reverse card' })).toBeNull()
  })

  it('adds a reverse card from the keyboard: announced, focus on the new link', async () => {
    const { api } = fakeMain()
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const add = await screen.findByRole('button', { name: 'Add reverse card' })
    expect(screen.queryByText('Related cards')).toBeNull()
    await tabUntil(user, (el) => el === add)
    await user.keyboard('{Enter}')
    const link = await screen.findByRole('button', { name: 'Reverse: Powerhouse of the cell' })
    await waitFor(() => expect(document.activeElement).toBe(link))
    expect(api.callsTo('cards:addReverse')).toEqual([['card-1']])
    expect(screen.getByText('Reverse card added')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add reverse card' })).toBeNull()
  })

  it('offers no Add reverse card for a multiple-choice or reverse card', async () => {
    fakeMain({ kind: 'mcq' })
    const { unmount } = render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    await screen.findByText('multiple choice')
    expect(screen.queryByRole('button', { name: 'Add reverse card' })).toBeNull()
    unmount()
    fakeMain({ reverse: true })
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    await screen.findByRole('button', { name: 'Reverse: Powerhouse of the cell' })
    expect(screen.queryByRole('button', { name: 'Add reverse card' })).toBeNull()
  })

  it('edits a reverse note’s front and back with the writing keys and says both cards were updated', async () => {
    const { api } = fakeMain({ reverse: true })
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    const front = (await screen.findByLabelText('Front')) as HTMLTextAreaElement
    expect(front.value).toBe('Mitochondria')
    expect(screen.getByText(/saving updates both cards and regenerates their checks/)).toBeTruthy()
    await user.clear(front)
    await user.type(front, 'The mitochondrion{Enter}')
    expect(document.activeElement).toBe(screen.getByLabelText('Back'))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('cards:editNote')).toEqual([['note-1', { front: 'The mitochondrion', back: 'Powerhouse of the cell' }, true]]))
    expect(await screen.findByText('Both cards were updated.')).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'The mitochondrion' })).toBeTruthy()
    // The reverse card shows the new text too.
    await user.click(screen.getByRole('button', { name: 'Reverse: Powerhouse of the cell' }))
    expect(await screen.findByRole('heading', { name: 'Powerhouse of the cell' })).toBeTruthy()
    expect((screen.getByLabelText('Back') as HTMLTextAreaElement).value).toBe('Powerhouse of the cell')
    expect((screen.getByLabelText('Front') as HTMLTextAreaElement).value).toBe('The mitochondrion')
  })

  it('names both cards in the schedule choice and the repair copy', async () => {
    // Only the version's id matters here: the Edit card tab offers the schedule choice once the card has checks.
    const versions = [{ id: 'cs-1', version: 1, json: {} }]
    stubApi({
      'cards:get': () =>
        free({ status: 'needs_attention', status_reason: 'Hard to mark', active_check_set_id: 'cs-1', note: { id: 'note-1', kind: 'reverse', ord: 0 } }),
      'checks:versions': () => versions,
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:getNote': () => ({ id: 'note-1', kind: 'reverse', fields: { front: 'Mitochondria', back: 'Powerhouse of the cell' }, created_at: '', updated_at: '', cards: [{ id: 'card-1', ord: 0, tags: [] }, { id: 'card-2', ord: 1, tags: [] }] })
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="edit" />)
    expect(await screen.findByText(/also updates the reverse card and regenerates its checks/)).toBeTruthy()
    expect(await screen.findByText('Reset both schedules')).toBeTruthy()
    expect(screen.getByText('Keep both schedules')).toBeTruthy()
  })
})

describe('CardDetail cloze cards', () => {
  const TWO = 'The {{c1::mitochondria}} makes {{c2::ATP}}'
  const THREE = 'The {{c1::mitochondria}} makes {{c2::ATP}} from {{c3::glucose}}'

  /** A fake main process holding one cloze note; its cards are made and deleted as editCloze would. */
  function fakeCloze(text: string, extra = 'Chapter 4') {
    // `hold`, while set, keeps every passage preview waiting until it settles.
    const state = { text, extra, updated: 0, ids: new Map<number, string>(), hold: null as Promise<void> | null }
    for (const n of clozeCards(text).map((c) => c.ord)) state.ids.set(n, `card-${n}`)
    const numbers = (t: string) => clozeCards(t).map((c) => c.ord)
    const note = (): NoteDetail => ({
      id: 'note-1',
      kind: 'cloze',
      fields: { text: state.text, extra: state.extra },
      created_at: '',
      updated_at: String(state.updated),
      cards: [...state.ids].sort(([a], [b]) => a - b).map(([ord, id]) => ({ id, ord, tags: [] }))
    })
    const changes = (t: string) => {
      const now = numbers(t)
      const had = [...state.ids.keys()]
      const old = clozeCards(state.text)
      const next = clozeCards(t)
      const same = (n: number) => old.find((c) => c.ord === n)?.answer === next.find((c) => c.ord === n)?.answer
      return {
        added: now.filter((n) => !had.includes(n)),
        changed: now.filter((n) => had.includes(n) && !same(n)),
        unchanged: now.filter((n) => had.includes(n) && same(n)),
        removed: had.filter((n) => !now.includes(n)).sort((a, b) => a - b)
      }
    }
    const api = stubApi({
      'cards:get': (id) => {
        const ord = [...state.ids].find(([, c]) => c === id)?.[0]
        if (ord === undefined) return null
        const card = clozeCards(state.text).find((c) => c.ord === ord)!
        return mcqCard({ kind: 'free', mcq: null, id, question: card.question, answer: card.answer, note: { id: 'note-1', kind: 'cloze', ord } })
      },
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:getNote': () => note(),
      'cards:previewCloze': async (t) => {
        await state.hold
        return { cards: clozeCards(t), passage: clozePassage(t), ...changes(t) }
      },
      'cards:editCloze': (_id, t, x) => {
        const c = changes(t)
        for (const n of c.removed) state.ids.delete(n)
        for (const n of c.added) state.ids.set(n, `card-${n}`)
        state.text = t.trim()
        state.extra = x.trim()
        state.updated++
        return { note: note(), ...c }
      },
      'media:pickImage': () => 'ab'.repeat(32)
    })
    return { api, state }
  }

  function Router({ initial }: { initial: Route }) {
    const [route, setRoute] = useState<Route>(initial)
    if (route.name !== 'card') return <p>At {route.name}</p>
    return <CardDetail id={route.id} back={route.back} nav={setRoute} cardsVersion={0} initialTab={route.tab} />
  }
  const passage = () => screen.getByLabelText('Passage') as HTMLTextAreaElement
  const relatedNames = () => [...document.querySelectorAll('.related-cards li')].map((li) => li.textContent)

  it('shows the filled passage with this card’s gap highlighted and the extra, and lists every gap', async () => {
    fakeCloze(TWO)
    render(<Router initial={{ name: 'card', id: 'card-2' }} />)
    const marks = await waitFor(() => {
      const m = [...document.querySelectorAll('.card-cloze mark')]
      expect(m).toHaveLength(1)
      return m
    })
    expect(marks[0].textContent).toBe('ATP')
    expect(document.querySelector('.card-cloze .cloze-passage-filled')?.textContent).toBe('The mitochondria makes ATP')
    expect(screen.getByText('Chapter 4')).toBeTruthy()
    expect(relatedNames()).toEqual(['gap 1', 'gap 2 (this card)'])
    expect(screen.getByRole('button', { name: 'gap 1' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /gap 2/ })).toBeNull()
  })

  it('edits the passage with the gap key and the writing keys: a third gap makes a card and the list names three', async () => {
    const { api } = fakeCloze(TWO)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(TWO))
    // No call to the card text edit main refuses for a note's card.
    expect(screen.queryByLabelText('Question')).toBeNull()
    await user.click(passage())
    await user.keyboard('{End} from glucose')
    passage().setSelectionRange(passage().value.length - 'glucose'.length, passage().value.length)
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    expect(passage().value).toBe(THREE)
    await waitFor(() => expect(screen.getByText('Makes 3 cards')).toBeTruthy())
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByLabelText('Extra (optional)'))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('cards:editCloze')).toEqual([['note-1', THREE, 'Chapter 4', true]]))
    expect(await screen.findByText('Saved: 1 card added.')).toBeTruthy()
    await waitFor(() => expect(relatedNames()).toEqual(['gap 1 (this card)', 'gap 2', 'gap 3']))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText('Extra (optional)'))
  })

  it('asks before deleting a removed gap’s card; Esc cancels with nothing saved, confirming deletes it', async () => {
    const { api } = fakeCloze(THREE)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(THREE))
    const edited = 'The {{c1::mitochondria}} makes ATP from {{c3::glucose}}'
    await user.clear(passage())
    await user.click(passage())
    await user.paste(edited)
    expect(await screen.findByText(/saving deletes 1 card \(gap 2\)/)).toBeTruthy()
    const save = screen.getByRole('button', { name: 'Save passage' })
    await user.click(save)
    const dialog = await screen.findByRole('dialog', { name: 'Delete 1 card?' })
    expect(within(dialog).getByText(/no longer has gap 2/)).toBeTruthy()
    expect(within(dialog).queryByText(/This card is one of them/)).toBeNull()
    expect(dialog.contains(document.activeElement)).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.callsTo('cards:editCloze')).toEqual([])
    expect(passage().value).toBe(edited)
    expect(document.activeElement).toBe(save)
    expect(relatedNames()).toEqual(['gap 1 (this card)', 'gap 2', 'gap 3'])

    await user.click(save)
    const again = await screen.findByRole('dialog', { name: 'Delete 1 card?' })
    await user.click(within(again).getByRole('button', { name: 'Delete 1 card and save' }))
    await waitFor(() => expect(api.callsTo('cards:editCloze')).toEqual([['note-1', edited, 'Chapter 4', true]]))
    await waitFor(() => expect(relatedNames()).toEqual(['gap 1 (this card)', 'gap 3']))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Saved: 1 card deleted.')).toBeTruthy()
  })

  it('removing this card’s own gap says so and then shows a card that remains', async () => {
    fakeCloze(TWO)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-2', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(TWO))
    await user.clear(passage())
    await user.click(passage())
    await user.paste('The {{c1::mitochondria}} makes ATP')
    await user.click(screen.getByRole('button', { name: 'Save passage' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete 1 card?' })
    expect(within(dialog).getByText(/This card is one of them/)).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Delete 1 card and save' }))
    await waitFor(() => expect(document.querySelector('.card-cloze mark')?.textContent).toBe('mitochondria'))
    expect(await screen.findByRole('heading', { name: 'The […] makes ATP' })).toBeTruthy()
  })

  it('focuses the heading of the card it moves to after deleting this card’s own gap', async () => {
    fakeCloze(TWO)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-2', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(TWO))
    await user.clear(passage())
    await user.click(passage())
    await user.paste('The {{c1::mitochondria}} makes ATP')
    await user.click(screen.getByRole('button', { name: 'Save passage' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete 1 card?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete 1 card and save' }))
    const heading = await screen.findByRole('heading', { name: 'The […] makes ATP' })
    await waitFor(() => expect(document.activeElement).toBe(heading))
  })

  it('drops the confirmation when the passage changes behind it, and saves only what it previewed', async () => {
    const { api } = fakeCloze(THREE)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(THREE))
    await user.clear(passage())
    await user.click(passage())
    await user.paste('The {{c1::mitochondria}} makes ATP from {{c3::glucose}}')
    const save = screen.getByRole('button', { name: 'Save passage' })
    await user.click(save)
    expect(await screen.findByRole('dialog', { name: 'Delete 1 card?' })).toBeTruthy()

    const other = 'The {{c1::mitochondria}} makes ATP from glucose'
    fireEvent.change(passage(), { target: { value: other } })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.callsTo('cards:editCloze')).toEqual([])
    expect(passage().value).toBe(other)

    // Saving again previews the changed passage, and Confirm saves exactly that one.
    await user.click(save)
    const again = await screen.findByRole('dialog', { name: 'Delete 2 cards?' })
    await user.click(within(again).getByRole('button', { name: 'Delete 2 cards and save' }))
    await waitFor(() => expect(api.callsTo('cards:editCloze')).toEqual([['note-1', other, 'Chapter 4', true]]))
  })

  it('saves nothing when the passage changes while the save’s preview loads', async () => {
    const { api, state } = fakeCloze(THREE)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(THREE))
    const edited = 'The {{c1::mitochondria}} makes ATP from {{c3::glucose}}'
    await user.clear(passage())
    await user.click(passage())
    await user.paste(edited)
    expect(await screen.findByText(/saving deletes 1 card \(gap 2\)/)).toBeTruthy()

    let release!: () => void
    state.hold = new Promise((r) => (release = r))
    const previews = api.callsTo('cards:previewCloze').length
    await user.click(screen.getByRole('button', { name: 'Save passage' }))
    await waitFor(() => expect(api.callsTo('cards:previewCloze').length).toBe(previews + 1))
    await user.type(passage(), ' today')
    state.hold = null
    release()
    await settle()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(api.callsTo('cards:editCloze')).toEqual([])
    expect(passage().value).toBe(`${edited} today`)

    // A save with no gap removed sends the text it previewed too, and nothing when the form changed meanwhile.
    await user.clear(passage())
    await user.click(passage())
    await user.paste(`${THREE} again`)
    state.hold = new Promise((r) => (release = r))
    await user.click(screen.getByRole('button', { name: 'Save passage' }))
    await user.type(passage(), '!')
    state.hold = null
    release()
    await settle()
    expect(api.callsTo('cards:editCloze')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Save passage' }))
    await waitFor(() => expect(api.callsTo('cards:editCloze')).toEqual([['note-1', `${THREE} again!`, 'Chapter 4', true]]))
  })

  it('names an invalid passage’s problem and saves nothing, Enter in Extra going back to Passage', async () => {
    const { api } = fakeCloze(TWO)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(TWO))
    await user.click(passage())
    await user.keyboard('{End} and {{{{c3::sugar')
    expect(await screen.findByText(/A gap is not closed/)).toBeTruthy()
    const save = screen.getByRole('button', { name: 'Save passage' })
    expect(save.getAttribute('aria-disabled')).toBe('true')
    await user.click(save)
    await user.click(screen.getByLabelText('Extra (optional)'))
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(passage())
    expect(api.callsTo('cards:previewCloze').every(([t]) => !t.includes('sugar'))).toBe(true)
    expect(api.callsTo('cards:editCloze')).toEqual([])
  })

  it('an image inserted into Extra from the keyboard is saved with the passage and shown with the card', async () => {
    const ref = `![](media:${'ab'.repeat(32)})`
    const { api } = fakeCloze(TWO)
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1', tab: 'edit' }} />)
    await waitFor(() => expect(passage().value).toBe(TWO))
    const extra = screen.getByLabelText('Extra (optional)') as HTMLTextAreaElement
    await user.click(extra)
    await user.keyboard('{End} ')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Insert image…' }))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(extra.value).toBe(`Chapter 4 ${ref}`))
    expect(document.activeElement).toBe(extra)
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('cards:editCloze')).toEqual([['note-1', TWO, `Chapter 4 ${ref}`, true]]))
    await waitFor(() => expect(document.querySelector('.card-cloze img.media-image')?.getAttribute('src')).toBe(`vr-media://m/${'ab'.repeat(32)}`))
  })
})

describe('CardDetail formatted text', () => {
  const mount = (over: Partial<Card>) => {
    stubApi({
      'cards:get': () => mcqCard(over),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />)
  }

  it('draws the heading and the answer formatted', async () => {
    mount({ kind: 'free', mcq: null, question: 'What is $\\frac{a}{b}$ for **a** = 6?', answer: 'Steps:\n- mix\n- bake' })
    const h1 = await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(h1.querySelector('.katex .mfrac')).toBeTruthy())
    expect(h1.querySelector('strong')?.textContent).toBe('a')
    expect(h1.querySelectorAll('p, div, ul')).toHaveLength(0)
    const answer = document.querySelector('.card-answer')!
    expect(answer.querySelector('.rt-p')?.textContent).toBe('Steps:')
    expect([...answer.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(['mix', 'bake'])
  })

  it('shows HTML in card text literally', async () => {
    mount({ kind: 'free', mcq: null, question: '<img src=x onerror=alert(1)>', answer: '<b>bold</b>' })
    const h1 = await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(h1.textContent).toBe('<img src=x onerror=alert(1)>'))
    expect(document.querySelectorAll('h1 img, .card-answer b')).toHaveLength(0)
    expect(document.querySelector('.card-answer .answer-text')?.textContent).toBe('<b>bold</b>')
  })

  it('shows no answer line for a multiple-choice card', async () => {
    mount({})
    await screen.findByRole('heading', { level: 1 })
    expect(document.querySelector('.card-answer')).toBeNull()
  })
})
