import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EVENTS } from '@shared/ipc'
import type { ExamDetail, ExamResult, Verdict } from '@shared/types'
import { stubApi } from '../testing/api'
import { ExamMarkingView, markingText } from './ExamMarking'

type Row = { verdict?: Verdict | null; marking?: boolean; error?: string | null; kind?: 'free' | 'mcq'; unanswered?: boolean }

/** An unanswered question as finishing records it: wrong, "not answered", no learner answer. */
const UNANSWERED: Row = { verdict: 'wrong', unanswered: true }

/** A submitted exam whose questions are in the given marking states. */
const examWith = (rows: Row[]): ExamDetail => {
  const results: ExamResult[] = rows.map((r, k) => ({
    position: k,
    card_id: `c${k}`,
    kind: r.kind ?? 'free',
    question: `Q${k + 1}?`,
    choices: null,
    answered: !r.unanswered,
    answer: r.unanswered ? null : 'A',
    flagged: false,
    learner_answer: r.unanswered ? null : 'A',
    answer_key: 'K',
    verdict: r.verdict ?? null,
    reason: r.unanswered ? 'not answered' : r.verdict ? 'because' : 'not marked yet',
    answer_ms: 1000,
    mark_error: r.error ?? null,
    marking: r.marking ?? false,
    adjusted_from: null,
    disputable: false
  }))
  return {
    id: 'exam-1',
    decks: [],
    size: rows.length,
    time_limit_ms: null,
    started_at: '2026-01-01T00:00:00.000Z',
    deadline: null,
    finished_at: '2026-01-01T00:10:00.000Z',
    score: results.filter((r) => r.verdict === 'correct').length,
    answered: rows.filter((r) => !r.unanswered).length,
    unmarked: results.filter((r) => r.verdict === null).length,
    adjusted: false,
    questions: results,
    results
  }
}

const rows = () => within(screen.getByRole('list')).getAllByRole('listitem')
const marks = () => rows().map((li) => (li.querySelector('.exam-mark') as HTMLElement).getAttribute('aria-label') ?? li.querySelector('.exam-mark')!.textContent)
const bar = () => screen.getByRole('progressbar', { name: 'Marking progress' })
const seeResults = () => screen.getByRole('button', { name: /See results/ }) as HTMLButtonElement

/** Renders the screen over a mutable "main process" state that `exam:get` reads. */
function setup(initial: Row[], stubs: Parameters<typeof stubApi>[0] = {}) {
  let state = examWith(initial)
  const api = stubApi({ 'exam:get': () => state, ...stubs })
  const onResults = vi.fn()
  render(<ExamMarkingView exam={state} onResults={onResults} />)
  /** Main marks something: the state changes, then the progress event fires. */
  const mark = async (next: Row[], position: number, examId = 'exam-1') => {
    state = examWith(next)
    await act(async () => api.emit(EVENTS.examMarkProgress, { exam_id: examId, position, verdict: null, error: null, pending: 0 }))
  }
  return { api, onResults, mark, set: (next: Row[]) => (state = examWith(next)) }
}

describe('ExamMarkingView', () => {
  it('shows multiple choice marked at once and free text as marking…, then flips each as its mark arrives', async () => {
    const { mark } = setup([{ kind: 'mcq', verdict: 'correct' }, { marking: true }, { marking: true }])
    expect(marks()).toEqual(['Correct', 'Marking…', 'Marking…'])
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(bar().getAttribute('aria-valuetext')).toBe('Marked 1 of 3 answers')
    expect(seeResults().disabled).toBe(true)

    await mark([{ kind: 'mcq', verdict: 'correct' }, { verdict: 'wrong' }, { marking: true }], 1)
    expect(marks()).toEqual(['Correct', 'Wrong', 'Marking…'])
    expect(bar().getAttribute('aria-valuenow')).toBe('2')
    expect(screen.getByText('Marked 2 of 3 answers')).toBeTruthy()
    expect(screen.getByRole('img', { name: '1 correct' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '1 wrong' })).toBeTruthy()
    expect(seeResults().disabled).toBe(true)

    await mark([{ kind: 'mcq', verdict: 'correct' }, { verdict: 'wrong' }, { verdict: 'unsure' }], 2)
    expect(marks()).toEqual(['Correct', 'Wrong', 'Unsure'])
    expect(screen.getByRole('img', { name: '1 unsure' })).toBeTruthy()
    expect(seeResults().disabled).toBe(false)
  })

  it('shows an unanswered question as not answered (–, not ✗) and counts progress out of the answered questions', async () => {
    const { mark } = setup([{ marking: true }, UNANSWERED, { marking: true }])
    expect(marks()).toEqual(['Marking…', 'Not answered', 'Marking…'])
    const mark2 = rows()[1].querySelector('.exam-mark')!
    expect(mark2.textContent).toBe('–')
    expect(mark2.classList.contains('muted')).toBe(true)
    expect(mark2.classList.contains('bad')).toBe(false)
    expect(bar().getAttribute('aria-valuenow')).toBe('0')
    expect(bar().getAttribute('aria-valuemax')).toBe('2')
    expect(screen.getByText('Marked 0 of 2 answers · 1 not answered')).toBeTruthy()
    expect(screen.getByRole('img', { name: '0 wrong' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '1 not answered' })).toBeTruthy()

    await mark([{ verdict: 'correct' }, UNANSWERED, { marking: true }], 0)
    expect(screen.getByText('Marked 1 of 2 answers · 1 not answered')).toBeTruthy()
    expect(seeResults().disabled).toBe(true)
  })

  it('once every answer is marked, tallies the not-answered count apart from wrong; the score still counts it wrong', async () => {
    const user = userEvent.setup()
    const { mark, onResults } = setup([{ verdict: 'correct' }, UNANSWERED, { marking: true }])
    await mark([{ verdict: 'correct' }, UNANSWERED, { verdict: 'correct' }], 2)
    expect(marks()).toEqual(['Correct', 'Not answered', 'Correct'])
    expect(bar().getAttribute('aria-valuenow')).toBe('2')
    expect(screen.getByText('Marked 2 of 2 answers · 1 not answered')).toBeTruthy()
    const tally = screen.getAllByRole('img').filter((el) => el.classList.contains('exam-tally-item'))
    expect(tally.map((el) => el.getAttribute('aria-label'))).toEqual(['2 correct', '0 wrong', '1 not answered'])
    expect(tally[2].textContent).toBe('– 1 not answered')
    await user.click(seeResults())
    expect(onResults).toHaveBeenCalledWith(expect.objectContaining({ score: 2, size: 3 }))
  })

  it('says "No answers to mark" when nothing was answered, with See results open', () => {
    setup([UNANSWERED, UNANSWERED])
    expect(screen.getByText('No answers to mark')).toBeTruthy()
    expect(bar().getAttribute('aria-valuetext')).toBe('No answers to mark')
    expect(screen.queryByText(/^Marked/)).toBeNull()
    expect(marks()).toEqual(['Not answered', 'Not answered'])
    expect(screen.getByRole('img', { name: '2 not answered' })).toBeTruthy()
    expect(seeResults().disabled).toBe(false)
  })

  it('leaves the tally without a not-answered item when every question was answered', () => {
    setup([{ verdict: 'correct' }, { verdict: 'wrong' }])
    expect(screen.queryByRole('img', { name: /not answered/ })).toBeNull()
  })

  it('ignores progress of other exams', async () => {
    const { api, mark } = setup([{ marking: true }])
    await act(async () => undefined)
    const reads = api.callsTo('exam:get').length
    await mark([{ verdict: 'correct' }], 0, 'exam-2')
    expect(api.callsTo('exam:get')).toHaveLength(reads)
  })

  it('stops listening when it unmounts: later progress reads nothing', async () => {
    const state = examWith([{ marking: true }])
    const api = stubApi({ 'exam:get': () => state })
    const view = render(<ExamMarkingView exam={state} onResults={() => undefined} />)
    await act(async () => undefined)
    const reads = api.callsTo('exam:get').length
    view.unmount()
    await act(async () => api.emit(EVENTS.examMarkProgress, { exam_id: 'exam-1', position: 0, verdict: 'correct', error: null, pending: 0 }))
    expect(api.callsTo('exam:get')).toHaveLength(reads)
  })

  it('reads the current state when it opens, so marks made while away show (resume)', async () => {
    let state = examWith([{ marking: true }, { marking: true }])
    stubApi({ 'exam:get': () => state })
    const opened = state
    state = examWith([{ verdict: 'correct' }, { marking: true }])
    render(<ExamMarkingView exam={opened} onResults={() => undefined} />)
    await screen.findByText('Marked 1 of 2 answers')
    expect(marks()).toEqual(['Correct', 'Marking…'])
  })

  it('shows a failure as ! with Retry for that answer, and Retry all failed; results open anyway', async () => {
    const user = userEvent.setup()
    const failed = [{ verdict: 'correct' as const }, { error: 'Jev is down' }, { error: 'Jev is down' }]
    const { api, onResults, set } = setup(failed, {
      'exam:retryMark': (_id, position) =>
        set([{ verdict: 'correct' }, { error: 'Jev is down', marking: position === 1 }, { error: 'Jev is down', marking: position === 2 }]),
      'exam:submit': () => examWith([{ verdict: 'correct' }, { marking: true }, { marking: true }])
    })
    expect(marks()).toEqual(['Correct', 'Not marked', 'Not marked'])
    expect(rows()[1].querySelector('.exam-mark')!.textContent).toBe('!')
    expect(screen.getByText(/2 couldn.t be marked: Jev is down/)).toBeTruthy()
    expect(seeResults().disabled).toBe(false)

    await user.click(within(rows()[1]).getByRole('button', { name: 'Retry' }))
    expect(api.callsTo('exam:retryMark')).toEqual([['exam-1', 1]])
    expect(marks()).toEqual(['Correct', 'Marking…', 'Not marked'])
    expect(seeResults().disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Retry all failed' }))
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
    expect(marks()).toEqual(['Correct', 'Marking…', 'Marking…'])
    expect(onResults).not.toHaveBeenCalled()
  })

  it('opens the results with See results or Enter once nothing is marking, with focus on See results', async () => {
    const user = userEvent.setup()
    const { onResults, mark } = setup([{ marking: true }])
    await mark([{ verdict: 'correct' }], 0)
    expect(document.activeElement).toBe(seeResults())
    await user.click(seeResults())
    expect(onResults).toHaveBeenCalledWith(expect.objectContaining({ score: 1 }))
    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Enter}')
    expect(onResults).toHaveBeenCalledTimes(2)
  })

  it('says "not answered" in words in the tally, and every settled mark and tally item has a tooltip', () => {
    setup([{ verdict: 'correct' }, UNANSWERED, UNANSWERED, { verdict: 'wrong' }, { error: 'Jev is down' }])
    const na = screen.getByRole('img', { name: '2 not answered' })
    expect(na.textContent).toBe('– 2 not answered')
    expect(na.getAttribute('title')).toBe('2 not answered')
    expect(screen.getByRole('img', { name: '1 wrong' }).getAttribute('title')).toBe('1 wrong')
    expect(screen.getByRole('img', { name: '1 correct' }).textContent).toBe('✓ 1')
    const titles = rows().map((li) => li.querySelector('.exam-mark')!.getAttribute('title'))
    expect(titles).toEqual(['Correct', 'Not answered', 'Not answered', 'Wrong', 'Jev is down'])
  })

  it('reaches Retry and Retry all failed with Tab and runs them with Enter; focus goes to See results after', async () => {
    const user = userEvent.setup()
    const { api, set } = setup([{ verdict: 'correct' }, { error: 'Jev is down' }, { error: 'Jev is down' }], {
      // Retrying question 2 marks it at once (its Retry goes away); retrying all fails question 3 again.
      'exam:retryMark': () => set([{ verdict: 'correct' }, { verdict: 'correct' }, { error: 'Jev is down' }]),
      'exam:submit': () => examWith([{ verdict: 'correct' }, { verdict: 'correct' }, { error: 'Jev is down' }])
    })
    await act(async () => undefined)
    expect(document.activeElement).toBe(seeResults())
    const order: string[] = []
    ;(document.activeElement as HTMLElement).blur()
    for (let k = 0; k < 4; k++) {
      await user.tab()
      order.push((document.activeElement as HTMLElement).textContent!)
    }
    expect(order).toEqual(['Retry', 'Retry', 'Retry all failed', 'See results↵'])
    await user.tab({ shift: true })
    await user.tab({ shift: true })
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(within(rows()[1]).getByRole('button', { name: 'Retry' }))
    await user.keyboard('{Enter}')
    expect(api.callsTo('exam:retryMark')).toEqual([['exam-1', 1]])
    expect(document.activeElement).toBe(seeResults())
    expect(marks()).toEqual(['Correct', 'Correct', 'Not marked'])
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retry all failed' }))
    await user.keyboard('{Enter}')
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
    // It failed again and is still shown, so it keeps focus for another try.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retry all failed' }))
  })
})

describe('markingText', () => {
  it('counts answers in the singular and plural, and the unanswered ones after', () => {
    expect(markingText(1, 1, 2)).toBe('Marked 1 of 1 answer · 2 not answered')
    expect(markingText(0, 3, 0)).toBe('Marked 0 of 3 answers')
    expect(markingText(0, 0, 3)).toBe('No answers to mark')
  })
})
