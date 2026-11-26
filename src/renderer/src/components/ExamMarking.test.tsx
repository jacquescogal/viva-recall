import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EVENTS } from '@shared/ipc'
import type { ExamDetail, ExamResult, Verdict } from '@shared/types'
import { stubApi } from '../testing/api'
import { ExamMarkingView } from './ExamMarking'

type Row = { verdict?: Verdict | null; marking?: boolean; error?: string | null; kind?: 'free' | 'mcq' }

/** A submitted exam whose questions are in the given marking states. */
const examWith = (rows: Row[]): ExamDetail => {
  const results: ExamResult[] = rows.map((r, k) => ({
    position: k,
    card_id: `c${k}`,
    kind: r.kind ?? 'free',
    question: `Q${k + 1}?`,
    choices: null,
    answered: true,
    answer: 'A',
    flagged: false,
    learner_answer: 'A',
    answer_key: 'K',
    verdict: r.verdict ?? null,
    reason: r.verdict ? 'because' : 'not marked yet',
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
    answered: rows.length,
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
    expect(marks()).toEqual(['correct', 'marking…', 'marking…'])
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(bar().getAttribute('aria-valuetext')).toBe('1 of 3 marked')
    expect(seeResults().disabled).toBe(true)

    await mark([{ kind: 'mcq', verdict: 'correct' }, { verdict: 'wrong' }, { marking: true }], 1)
    expect(marks()).toEqual(['correct', 'wrong', 'marking…'])
    expect(bar().getAttribute('aria-valuenow')).toBe('2')
    expect(screen.getByText('2 of 3 marked')).toBeTruthy()
    expect(screen.getByRole('img', { name: '1 correct' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '1 wrong' })).toBeTruthy()
    expect(seeResults().disabled).toBe(true)

    await mark([{ kind: 'mcq', verdict: 'correct' }, { verdict: 'wrong' }, { verdict: 'unsure' }], 2)
    expect(marks()).toEqual(['correct', 'wrong', 'unsure'])
    expect(screen.getByRole('img', { name: '1 unsure' })).toBeTruthy()
    expect(seeResults().disabled).toBe(false)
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
    await screen.findByText('1 of 2 marked')
    expect(marks()).toEqual(['correct', 'marking…'])
  })

  it('shows a failure as ! with Retry for that answer, and Retry all failed; results open anyway', async () => {
    const user = userEvent.setup()
    const failed = [{ verdict: 'correct' as const }, { error: 'Jev is down' }, { error: 'Jev is down' }]
    const { api, onResults, set } = setup(failed, {
      'exam:retryMark': (_id, position) =>
        set([{ verdict: 'correct' }, { error: 'Jev is down', marking: position === 1 }, { error: 'Jev is down', marking: position === 2 }]),
      'exam:submit': () => examWith([{ verdict: 'correct' }, { marking: true }, { marking: true }])
    })
    expect(marks()).toEqual(['correct', 'not marked', 'not marked'])
    expect(rows()[1].querySelector('.exam-mark')!.textContent).toBe('!')
    expect(screen.getByText(/2 couldn.t be marked: Jev is down/)).toBeTruthy()
    expect(seeResults().disabled).toBe(false)

    await user.click(within(rows()[1]).getByRole('button', { name: 'Retry' }))
    expect(api.callsTo('exam:retryMark')).toEqual([['exam-1', 1]])
    expect(marks()).toEqual(['correct', 'marking…', 'not marked'])
    expect(seeResults().disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Retry all failed' }))
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
    expect(marks()).toEqual(['correct', 'marking…', 'marking…'])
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
})
