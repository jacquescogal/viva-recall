import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Card } from '@shared/types'
import type { SessionRecord } from '../studyStats'
import { stubApi } from '../testing/api'
import { deck, mcqCard } from '../testing/fixtures'
import { StudyScreen } from './Study'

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
    expect(bar().getAttribute('aria-valuetext')).toBe('Card 1 of 3 · 3 left')
    expect(screen.queryByText(/1 \/ 3/)).toBeNull()
    await user.hover(bar())
    expect(screen.getByRole('tooltip').textContent).toBe('Card 1 of 3 · 3 left')
    await user.unhover(bar())
    expect(screen.queryByRole('tooltip')).toBeNull()

    await answer(user)
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    // Focus goes to the action row's Next button, not the bar.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Next/ }))

    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 2?')
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(bar().getAttribute('aria-valuetext')).toBe('Card 2 of 3 · 2 left')
    expect(document.activeElement).not.toBe(bar())

    await answer(user)
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await screen.findByText('Question 3?')
    await answer(user)
    // The last card's outcome is recorded: full before the summary shows.
    expect(bar().getAttribute('aria-valuenow')).toBe('3')
    expect((bar().querySelector('.session-progress-fill') as HTMLElement).style.width).toBe('100%')
    expect(bar().getAttribute('aria-valuetext')).toBe('Card 3 of 3 · 0 left')
  })

  it('keeps number keys and Enter working with the bar focused', async () => {
    const user = userEvent.setup()
    const api = setup()
    await user.click(await screen.findByRole('button', { name: /Start session/ }))
    await screen.findByText('Question 1?')
    // Focus starts on the option list; Shift+Tab lands on the bar just before it.
    expect(document.activeElement).toBe(screen.getByRole('radiogroup'))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(bar())

    await user.keyboard('1')
    expect(screen.getByRole('radio', { name: /1945/ }).getAttribute('aria-checked')).toBe('true')
    await user.keyboard('{Enter}')
    await screen.findByRole('button', { name: /Next/ })
    expect(api.callsTo('study:submit')).toEqual([['card-1', '1945', expect.any(Number)]])
  })
})
