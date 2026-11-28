import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Deck, ExamPlan } from '@shared/types'
import { stubApi, type ApiStubs } from '../testing/api'
import { deck } from '../testing/fixtures'
import { DeckHeader, type DeckForm } from './DeckPane'
import { examCountdown, OPTIMISM_NOTE, planFigures, planHeadline } from './ExamPlanner'

const LIMITS = { newPerDay: 30, reviewsPerDay: 300 }
const STATS = { bio: { cards: 100, due: 0 } }

const plan = (over: Partial<ExamPlan> = {}): ExamPlan => ({
  examDate: '2026-12-10',
  today: '2026-11-28',
  status: 'upcoming',
  daysLeft: 12,
  bufferDays: 2,
  cards: 100,
  unstarted: 100,
  startDays: 10,
  insideBuffer: false,
  newStartedToday: 0,
  neededNewPerDay: 10,
  suggestedNewPerDay: 10,
  currentNewPerDay: 30,
  meetsCurrentLimit: true,
  expectedReviewsPerDay: 24.6,
  predictedRecall: 0.873,
  ...over
})

/** The Library's way of keeping the header: a form slot, and decks reloaded when main says they changed. */
function Host({ initial, rerender }: { initial: Deck[]; rerender: { current: (decks: Deck[]) => void } }) {
  const [decks, setDecks] = useState(initial)
  const [form, setForm] = useState<DeckForm | null>(null)
  rerender.current = setDecks
  return (
    <DeckHeader
      deckId="bio"
      decks={decks}
      stats={STATS}
      defaultLimits={LIMITS}
      form={form}
      setForm={setForm}
      onCreated={() => undefined}
      onMoved={() => undefined}
      onDeleted={() => undefined}
      onNavigate={() => undefined}
    />
  )
}

/** A main process stand-in holding Bio's exam date and new-card limit; plans come from `planFor`. */
function mount(start: Partial<Deck> = {}, planFor: (d: Deck) => ExamPlan | null | Promise<ExamPlan | null> = () => plan(), extra: ApiStubs = {}) {
  let bio = deck({ id: 'bio', name: 'Bio', ...start })
  const rerender = { current: (_: Deck[]) => {} }
  const api = stubApi({
    'decks:inheritedRetention': () => ({ value: 0.9, from: null }),
    'decks:setExamDate': (_id, date) => {
      bio = { ...bio, exam_date: date }
      return bio
    },
    'planner:plan': () => (bio.exam_date ? planFor(bio) : null),
    'planner:apply': () => {
      bio = { ...bio, new_per_day: 10 }
      // As the decks-changed event makes the Library reload its decks.
      rerender.current([bio])
      return bio
    },
    ...extra
  })
  render(<Host initial={[bio]} rerender={rerender} />)
  return { api, user: userEvent.setup(), rerender: () => rerender.current([{ ...bio }]) }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const dateField = () => screen.getByLabelText('Exam date') as HTMLInputElement
const status = () => screen.getByRole('status')

async function open(user: ReturnType<typeof userEvent.setup>) {
  button('Exam planner').focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(document.activeElement).toBe(dateField()))
}

describe('ExamPlanner text', () => {
  it('counts down in days', () => {
    expect(examCountdown(12)).toBe('Exam in 12 days')
    expect(examCountdown(1)).toBe('Exam in 1 day')
    expect(examCountdown(0)).toBe('Exam today')
    expect(examCountdown(-3)).toBe('Exam was 3 days ago')
  })

  it('says on track or behind, naming the limit', () => {
    expect(planHeadline(plan())).toBe('Exam in 12 days. On track: your limit of 30 new cards a day is enough.')
    expect(planHeadline(plan({ currentNewPerDay: 5, meetsCurrentLimit: false }))).toBe('Exam in 12 days. Behind: your limit of 5 new cards a day is too low.')
    expect(planHeadline(plan({ status: 'passed', daysLeft: -3 }))).toBe('Exam was 3 days ago.')
  })

  it('lists the figures, and the buffer case', () => {
    expect(planFigures(plan())).toEqual([
      '100 cards, 100 not started yet.',
      'It takes 10 new cards a day to start them all 2 days before the exam.',
      'About 25 reviews a day until the exam.',
      'Predicted recall on exam day: 87%.'
    ])
    expect(planFigures(plan({ daysLeft: 2, bufferDays: 3, unstarted: 40, cards: 40, insideBuffer: true, neededNewPerDay: 40 }))[1]).toBe(
      'The exam is within the 3-day buffer: start all 40 today.'
    )
    expect(planFigures(plan({ status: 'passed', daysLeft: -3, neededNewPerDay: null, suggestedNewPerDay: null, expectedReviewsPerDay: null, predictedRecall: 0.5 }))).toEqual([
      '100 cards, 100 not started yet.',
      'Predicted recall now: 50%.'
    ])
  })
})

describe('ExamPlanner panel', () => {
  it('a date typed and confirmed with Enter sets it and shows the plan with the optimism note', async () => {
    const { api, user } = mount()
    await open(user)
    // No date yet: nothing to plan, so nothing is asked for.
    expect(api.callsTo('planner:plan')).toHaveLength(0)
    fireEvent.change(dateField(), { target: { value: '2026-12-10' } })
    expect(api.callsTo('decks:setExamDate')).toHaveLength(0)
    await user.keyboard('{Enter}')
    await waitFor(() => expect(status().textContent).toBe('Exam in 12 days. On track: your limit of 30 new cards a day is enough.'))
    expect(api.callsTo('decks:setExamDate')).toEqual([['bio', '2026-12-10']])
    expect(api.callsTo('planner:plan')).toEqual([['bio', expect.any(Number)]])
    expect(screen.getByText('It takes 10 new cards a day to start them all 2 days before the exam.')).toBeTruthy()
    expect(screen.getByText(OPTIMISM_NOTE)).toBeTruthy()
    // Focus stays in the field.
    expect(document.activeElement).toBe(dateField())
  })

  it('on track: only the on-track message, no lower pace offered', async () => {
    // The 30 limit is higher than the 10 needed: advice only, so nothing is offered to apply.
    const { api, user } = mount({ exam_date: '2026-12-10' })
    await open(user)
    await waitFor(() => expect(status().textContent).toBe('Exam in 12 days. On track: your limit of 30 new cards a day is enough.'))
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
    expect(api.callsTo('planner:apply')).toHaveLength(0)
  })

  it('closing while a date is being saved asks for no plan afterwards', async () => {
    let release: () => void = () => {}
    const { api, user } = mount({}, () => plan(), {
      'decks:setExamDate': (_id, date) => new Promise((r) => (release = () => r(deck({ id: 'bio', name: 'Bio', exam_date: date }))))
    })
    await open(user)
    fireEvent.change(dateField(), { target: { value: '2026-12-10' } })
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('decks:setExamDate')).toHaveLength(1))
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Exam date')).toBeNull()
    release()
    await new Promise((r) => setTimeout(r, 20))
    expect(api.callsTo('planner:plan')).toHaveLength(0)
  })

  it('behind: "Use 10 new cards a day" sets the limit, says on track and focuses the status', async () => {
    const { api, user } = mount({ exam_date: '2026-12-10', new_per_day: 5 }, (d) =>
      d.new_per_day === 10 ? plan({ currentNewPerDay: 10 }) : plan({ currentNewPerDay: 5, meetsCurrentLimit: false })
    )
    await open(user)
    await waitFor(() => expect(status().textContent).toBe('Exam in 12 days. Behind: your limit of 5 new cards a day is too low.'))
    expect(screen.getByText(/^Limits: 5 new/)).toBeTruthy()
    await user.tab() // Set date
    await user.tab() // Clear
    await user.tab()
    expect(document.activeElement).toBe(button('Use 10 new cards a day'))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(status().textContent).toBe('Exam in 12 days. On track: your limit of 10 new cards a day is enough.'))
    expect(api.callsTo('planner:apply')).toEqual([['bio', expect.any(Number)]])
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
    expect(screen.getByText(/^Limits: 10 new/)).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(status()))
    // Asked once on opening and once after applying; the decks reload in between asked for nothing.
    expect(api.callsTo('planner:plan')).toHaveLength(2)
  })

  it('Clear removes the date and the plan, announces it and focuses the date field', async () => {
    const { api, user } = mount({ exam_date: '2026-12-10' })
    await open(user)
    await screen.findByText(OPTIMISM_NOTE)
    button('Clear').focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(status().textContent).toBe('Exam date cleared.'))
    expect(api.callsTo('decks:setExamDate')).toEqual([['bio', null]])
    expect(dateField().value).toBe('')
    expect(document.activeElement).toBe(dateField())
    expect(screen.queryByText(OPTIMISM_NOTE)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('a passed exam offers no suggestion', async () => {
    const { user } = mount({ exam_date: '2026-11-25' }, () =>
      plan({ status: 'passed', daysLeft: -3, neededNewPerDay: null, suggestedNewPerDay: null, meetsCurrentLimit: null, expectedReviewsPerDay: null, predictedRecall: 0.4 })
    )
    await open(user)
    await waitFor(() => expect(status().textContent).toBe('Exam was 3 days ago.'))
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull()
  })

  it('asks once on opening, not again when the pane renders again, and shows a busy state meanwhile', async () => {
    let release: (p: ExamPlan) => void = () => {}
    const { api, user, rerender } = mount({ exam_date: '2026-12-10' }, () => new Promise<ExamPlan>((r) => (release = r)))
    await open(user)
    expect(screen.getByText('Working out the plan…')).toBeTruthy()
    expect(document.querySelector('.exam-plan')!.getAttribute('aria-busy')).toBe('true')
    rerender()
    release(plan())
    await waitFor(() => expect(status().textContent).toMatch(/^Exam in 12 days/))
    expect(screen.queryByText('Working out the plan…')).toBeNull()
    rerender()
    expect(api.callsTo('planner:plan')).toHaveLength(1)
  })

  it('ignores a reply to an older request that arrives after the newer one', async () => {
    const pending: ((p: ExamPlan) => void)[] = []
    const { user } = mount({ exam_date: '2026-12-10' }, () => new Promise<ExamPlan>((r) => pending.push(r)))
    await open(user)
    fireEvent.change(dateField(), { target: { value: '2026-12-20' } })
    await user.keyboard('{Enter}')
    await waitFor(() => expect(pending).toHaveLength(2))
    pending[1](plan({ examDate: '2026-12-20', daysLeft: 22 }))
    await waitFor(() => expect(status().textContent).toMatch(/^Exam in 22 days/))
    pending[0](plan())
    await new Promise((r) => setTimeout(r, 20))
    expect(status().textContent).toMatch(/^Exam in 22 days/)
  })

  it('Esc closes the panel with focus back on Exam planner', async () => {
    const { user } = mount()
    await open(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Exam date')).toBeNull()
    expect(document.activeElement).toBe(button('Exam planner'))
  })
})
