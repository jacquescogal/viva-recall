import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { ExamDetail, ExamQuestion, ExamResult } from '@shared/types'
import { ipcError, stubApi, type ApiStubs } from '../testing/api'
import { deck } from '../testing/fixtures'
import { ExamScreen } from './Exam'
import { reasonText } from './ExamResults'

/** A running multiple-choice exam of `size` questions with the first `answered` already answered ("1945"). */
const exam = (size: number, answered: number, extra: (q: ExamQuestion) => Partial<ExamQuestion> = () => ({})): ExamDetail => ({
  id: 'exam-1',
  decks: [],
  size,
  time_limit_ms: null,
  started_at: '2026-01-01T00:00:00.000Z',
  deadline: null,
  finished_at: null,
  score: null,
  answered,
  unmarked: answered,
  adjusted: false,
  results: null,
  questions: Array.from({ length: size }, (_, k) => {
    const q: ExamQuestion = {
      position: k,
      card_id: `card-${k + 1}`,
      kind: 'mcq' as const,
      question: `Q${k + 1}?`,
      choices: ['1945', '1918'],
      answered: k < answered,
      answer: k < answered ? '1945' : null,
      flagged: false
    }
    return { ...q, ...extra(q) }
  })
})

/** The submitted exam `exam:submit` returns: every question marked correct. */
const finished = (detail: ExamDetail): ExamDetail => ({
  ...detail,
  finished_at: '2026-01-01T00:10:00.000Z',
  score: detail.size,
  unmarked: 0,
  results: detail.questions.map((q) => ({
    ...q,
    learner_answer: q.answer,
    answer_key: '1945',
    verdict: 'correct',
    reason: 'Chose "1945"',
    answer_ms: 1000,
    mark_error: null,
    marking: false,
    adjusted_from: null,
    disputable: false
  }))
})

const start = async (detail: ExamDetail, stubs: ApiStubs = {}) => {
  const user = userEvent.setup()
  let answered = detail.answered
  const api = stubApi({
    'exam:list': () => [],
    'decks:list': () => [deck()],
    'decks:stats': () => ({}),
    'exam:start': () => detail,
    'exam:answer': () => ({ kind: 'recorded', answered: Math.min(detail.size, ++answered), size: detail.size }),
    'exam:flag': () => undefined,
    'exam:submit': () => finished(detail),
    'exam:get': () => finished(detail),
    ...stubs
  })
  render(<ExamScreen nav={() => undefined} calibrated />)
  await user.click(await screen.findByRole('button', { name: /Start exam/ }))
  return { user, api }
}

/** From the marking screen, once nothing is marking, to the results. */
const seeResults = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole('heading', { name: 'Marking' })
  await user.click(screen.getByRole('button', { name: /See results/ }))
  await screen.findByText('Exam results')
}

const bar = () => screen.getByRole('progressbar', { name: 'Exam progress' })
const fill = () => (bar().querySelector('.session-progress-fill') as HTMLElement).style.width
const trigger = () => screen.getByRole('button', { name: /^Question \d+ of \d+/ })
const options = () => within(screen.getByRole('listbox', { name: 'Questions' })).getAllByRole('option')

describe('Exam progress tracker', () => {
  it('shows the shared tracker: answered fill and "Question i of n" beside the bar', async () => {
    await start(exam(12, 2))
    await screen.findByText('Q3?')
    expect(fill()).toBe(`${(2 / 12) * 100}%`)
    expect(trigger().classList.contains('session-progress-text')).toBe(true)
    expect(trigger().textContent).toBe('Question 3 of 12▾')
    expect(bar().getAttribute('aria-valuemin')).toBe('0')
    expect(bar().getAttribute('aria-valuemax')).toBe('12')
    expect(bar().getAttribute('aria-valuenow')).toBe('2')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 3 of 12')
    expect(bar().hasAttribute('tabindex')).toBe(false)
  })

  it('advances when an answer is saved', async () => {
    const { user } = await start(exam(10, 0))
    await screen.findByText('Q1?')
    expect(fill()).toBe('0%')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 10')
    await user.keyboard('1')
    await user.keyboard('{Enter}')
    await screen.findByText('Q2?')
    expect(fill()).toBe(`${(1 / 10) * 100}%`)
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(trigger().textContent).toContain('Question 2 of 10')
  })
})

describe('Question navigator', () => {
  it('lists every question with number, snippet and answered/flagged marks, and jumps on click', async () => {
    const { user } = await start(exam(12, 2, (q) => ({ flagged: q.position === 4 })))
    await screen.findByText('Q3?')
    await user.click(trigger())
    const rows = options()
    expect(rows).toHaveLength(12)
    expect(rows[0].getAttribute('aria-label')).toBe('1. Q1? — answered')
    expect(rows[2].getAttribute('aria-label')).toBe('3. Q3? — unanswered')
    expect(rows[4].getAttribute('aria-label')).toBe('5. Q5? — unanswered, flagged')
    expect(rows[2].getAttribute('aria-selected')).toBe('true')
    expect(rows[4].querySelector('.qnav-flag')).toBeTruthy()
    expect(rows[0].querySelector('.qnav-dot.on')).toBeTruthy()
    await user.click(rows[6])
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(await screen.findByText('Q7?')).toBeTruthy()
    expect(trigger().textContent).toContain('Question 7 of 12')
  })

  it('works from the keyboard alone, and number keys and Enter still answer afterwards', async () => {
    const { user, api } = await start(exam(5, 0))
    await screen.findByText('Q1?')
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(document.activeElement).toBe(trigger())
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('listbox', { name: 'Questions' }))
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(await screen.findByText('Q3?')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('radiogroup', { name: 'Options' }))
    await user.keyboard('2')
    await user.keyboard('{Enter}')
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 2, '1918', expect.any(Number)]])
  })

  it('Escape closes without jumping and returns focus to the button; End and Home move', async () => {
    const { user } = await start(exam(5, 0))
    await screen.findByText('Q1?')
    await user.click(trigger())
    await user.keyboard('{End}')
    expect(screen.getByRole('listbox').getAttribute('aria-activedescendant')).toBe(options()[4].id)
    await user.keyboard('{Home}')
    expect(screen.getByRole('listbox').getAttribute('aria-activedescendant')).toBe(options()[0].id)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(trigger())
    expect(screen.getByText('Q1?')).toBeTruthy()
  })
})

describe('Flags and editable answers', () => {
  it('"Come back to this" flags the question, shown in the navigator, and stores it', async () => {
    const { user, api } = await start(exam(4, 0))
    await screen.findByText('Q1?')
    const toggle = screen.getByRole('button', { name: /Come back to this/ })
    await user.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(api.callsTo('exam:flag')).toEqual([['exam-1', 0, true]])
    await user.click(trigger())
    expect(options()[0].getAttribute('aria-label')).toBe('1. Q1? — unanswered, flagged')
    await user.keyboard('{Escape}')
    await user.click(toggle)
    expect(api.callsTo('exam:flag')).toEqual([
      ['exam-1', 0, true],
      ['exam-1', 0, false]
    ])
  })

  it('an answered question opens pre-filled and saving replaces its answer', async () => {
    const { user, api } = await start(exam(3, 1))
    await screen.findByText('Q2?')
    await user.click(trigger())
    await user.click(options()[0])
    await screen.findByText('Q1?')
    expect(screen.getByRole('radio', { name: /1945/ }).getAttribute('aria-checked')).toBe('true')
    await user.click(screen.getByRole('radio', { name: /1918/ }))
    await user.click(screen.getByRole('button', { name: /^Save/ }))
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 0, '1918', expect.any(Number)]])
    // Back to the next unanswered question.
    expect(await screen.findByText('Q2?')).toBeTruthy()
  })

  it('pre-fills a free-text answer', async () => {
    await start(exam(2, 1, (q) => ({ kind: 'free', choices: null, answer: q.position === 0 ? 'Mitochondria' : null })), {})
    await screen.findByText('Q2?')
    const user = userEvent.setup()
    await user.click(trigger())
    await user.click(options()[0])
    expect((await screen.findByRole('textbox')) as HTMLTextAreaElement).toHaveProperty('value', 'Mitochondria')
  })
})

describe('Review step and submitting', () => {
  it('Finish opens the review: every question with status, flag and answer preview; selecting one goes back', async () => {
    const { user, api } = await start(exam(5, 3, (q) => ({ flagged: q.position === 1 })))
    await screen.findByText('Q4?')
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    const rows = within(screen.getByRole('list')).getAllByRole('button')
    expect(rows).toHaveLength(5)
    expect(rows.map((r) => r.textContent)).toEqual([
      '1Q1?1945Answered',
      '2Q2?1945⚑ FlaggedAnswered',
      '3Q3?1945Answered',
      '4Q4?No answerUnanswered',
      '5Q5?No answerUnanswered'
    ])
    expect(api.callsTo('exam:submit')).toEqual([])
    await user.click(rows[1])
    expect(await screen.findByText('Q2?')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /1945/ }).getAttribute('aria-checked')).toBe('true')
  })

  it('asks to confirm with the unanswered and flagged counts, then submits and shows results', async () => {
    const { user, api } = await start(exam(4, 2, (q) => ({ flagged: q.position === 0 })))
    await screen.findByText('Q3?')
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    await user.click(screen.getByRole('button', { name: 'Submit exam' }))
    expect(screen.getByText('Submit the exam? 2 unanswered questions will count as wrong. 1 question is flagged to come back to.')).toBeTruthy()
    expect(api.callsTo('exam:submit')).toEqual([])
    const confirm = screen.getAllByRole('button', { name: 'Submit exam' }).at(-1)!
    await user.click(confirm)
    await seeResults(user)
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
    expect(screen.getByText('⚑ Flagged')).toBeTruthy()
  })

  it('saving the last unanswered question shows the review; Submit exam then submits without asking', async () => {
    let release: () => void = () => undefined
    const detail = exam(2, 1)
    const { user, api } = await start(detail, {
      'exam:submit': () => new Promise((r) => (release = () => r(finished(detail))))
    })
    await screen.findByText('Q2?')
    await user.keyboard('1{Enter}')
    expect(await screen.findByRole('heading', { name: 'Review' })).toBeTruthy()
    expect(api.callsTo('exam:submit')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Submit exam' }))
    expect(await screen.findByText('Submitting…')).toBeTruthy()
    await act(async () => release())
    await seeResults(user)
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
  })

  it('a fully answered exam resumes at the review step', async () => {
    const detail = exam(2, 2)
    const user = userEvent.setup()
    stubApi({
      'exam:list': () => [detail],
      'exam:get': () => detail,
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(<ExamScreen nav={() => undefined} calibrated />)
    await user.click(await screen.findByRole('button', { name: 'Resume' }))
    expect(await screen.findByRole('heading', { name: 'Review' })).toBeTruthy()
  })

  it('time running out submits straight away, without the review step', async () => {
    const detail = { ...exam(3, 0), deadline: new Date(Date.now() + 400).toISOString(), time_limit_ms: 60_000 }
    const { api } = await start(detail)
    await screen.findByText('Q1?')
    expect(await screen.findByRole('heading', { name: 'Marking' }, { timeout: 3000 })).toBeTruthy()
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
    expect(screen.queryByRole('heading', { name: 'Review' })).toBeNull()
  })

  it('results show answers that could not be marked, and Try again marks them on the marking screen', async () => {
    const detail = exam(2, 2)
    const failed = finished(detail)
    failed.unmarked = 1
    failed.score = 1
    failed.results![1] = { ...failed.results![1], verdict: null, reason: 'not marked yet', mark_error: 'Jev is down' }
    let fixed = false
    const { user, api } = await start(detail, {
      'exam:submit': () => (api.callsTo('exam:submit').length > 1 ? ((fixed = true), finished(detail)) : failed),
      'exam:get': () => (fixed ? finished(detail) : failed)
    })
    await user.click(await screen.findByRole('button', { name: 'Submit exam' }))
    await seeResults(user)
    expect(screen.getByText(/1 answer couldn.t be marked: Jev is down/)).toBeTruthy()
    expect(screen.getByText('Not marked')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await seeResults(user)
    await screen.findByText(`${detail.size} / ${detail.size}`)
    expect(screen.queryByText('Not marked')).toBeNull()
  })
})

describe('Opening finished exams and time-up drafts', () => {
  /** A finished exam whose second answer was never marked (its deadline passed while the app was closed). */
  const unmarkedExam = (): ExamDetail => {
    const f = finished(exam(2, 2))
    f.unmarked = 1
    f.score = 1
    f.results![1] = { ...f.results![1], verdict: null, reason: 'not marked yet' }
    return f
  }

  it('lists a finished exam with unmarked answers as "· N not marked", and opening it marks them', async () => {
    const detail = unmarkedExam()
    const user = userEvent.setup()
    const api = stubApi({
      'exam:list': () => [detail],
      'exam:get': () => detail,
      'exam:submit': () => ({ ...detail, results: detail.results!.map((r) => ({ ...r, marking: r.verdict === null })) }),
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(<ExamScreen nav={() => undefined} calibrated />)
    expect(await screen.findByText('1 / 2 · 1 not marked')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(await screen.findByRole('heading', { name: 'Marking' })).toBeTruthy()
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
  })

  it('opens a finished exam with every answer marked straight at its results', async () => {
    const detail = finished(exam(2, 2))
    const user = userEvent.setup()
    const api = stubApi({ 'exam:list': () => [detail], 'exam:get': () => detail, 'decks:list': () => [deck()], 'decks:stats': () => ({}) })
    render(<ExamScreen nav={() => undefined} calibrated />)
    expect(await screen.findByText('2 / 2')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(await screen.findByText('Exam results')).toBeTruthy()
    expect(api.callsTo('exam:submit')).toEqual([])
  })

  it('saves a typed draft when time runs out, before submitting', async () => {
    const detail = {
      ...exam(2, 0, () => ({ kind: 'free' as const, choices: null })),
      deadline: new Date(Date.now() + 1500).toISOString(),
      time_limit_ms: 60_000
    }
    const { user, api } = await start(detail)
    await screen.findByText('Q1?')
    await user.type(screen.getByRole('textbox'), 'Typed in time')
    await screen.findByRole('heading', { name: 'Marking' }, { timeout: 3000 })
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 0, 'Typed in time', expect.any(Number)]])
    const order = api.calls.map((c) => c.channel).filter((c) => c === 'exam:answer' || c === 'exam:submit')
    expect(order).toEqual(['exam:answer', 'exam:submit'])
  })
})

describe('Leaving a question saves its draft', () => {
  const freeExam = (answered: number) =>
    exam(4, answered, (q) => ({ kind: 'free', choices: null, answer: q.position < answered ? `A${q.position + 1}` : null }))

  it('a navigator jump saves a typed draft first, then goes to the chosen question', async () => {
    const { user, api } = await start(freeExam(0))
    await screen.findByText('Q1?')
    await user.type(screen.getByRole('textbox'), 'Mitochondria')
    await user.click(trigger())
    await user.click(options()[2])
    expect(await screen.findByText('Q3?')).toBeTruthy()
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 0, 'Mitochondria', expect.any(Number)]])
    await user.click(trigger())
    expect(options()[0].getAttribute('aria-label')).toBe('1. Q1? — answered')
  })

  it('Finish saves a picked option first, then shows the review', async () => {
    const { user, api } = await start(exam(3, 0))
    await screen.findByText('Q1?')
    await user.click(screen.getByRole('radio', { name: /1918/ }))
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    expect(await screen.findByRole('heading', { name: 'Review' })).toBeTruthy()
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 0, '1918', expect.any(Number)]])
    expect(screen.getAllByText('1918')).toHaveLength(1)
  })

  it('Skip for now saves a draft first', async () => {
    const { user, api } = await start(freeExam(0))
    await screen.findByText('Q1?')
    await user.type(screen.getByRole('textbox'), 'Half an answer')
    await user.click(screen.getByRole('button', { name: 'Skip for now' }))
    expect(await screen.findByText('Q2?')).toBeTruthy()
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 0, 'Half an answer', expect.any(Number)]])
  })

  it('stays on the question with the error when saving the draft fails', async () => {
    const { user, api } = await start(freeExam(0), { 'exam:answer': () => ipcError('Database is locked') })
    await screen.findByText('Q1?')
    await user.type(screen.getByRole('textbox'), 'Mitochondria')
    await user.click(trigger())
    await user.click(options()[2])
    expect(await screen.findByText('Database is locked')).toBeTruthy()
    expect(screen.getByText('Q1?')).toBeTruthy()
    expect(trigger().textContent).toContain('Question 1 of 4')
    expect(api.callsTo('exam:answer')).toHaveLength(1)
  })

  it('a jump whose save answers the last question still goes to the chosen question', async () => {
    const { user, api } = await start(exam(3, 2))
    await screen.findByText('Q3?')
    await user.click(screen.getByRole('radio', { name: /1918/ }))
    await user.click(trigger())
    await user.click(options()[0])
    expect(await screen.findByText('Q1?')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Review' })).toBeNull()
    expect(api.callsTo('exam:answer')).toEqual([['exam-1', 2, '1918', expect.any(Number)]])
  })

  it('a whitespace-only draft counts as empty and sends nothing', async () => {
    const { user, api } = await start(freeExam(0))
    await screen.findByText('Q1?')
    await user.type(screen.getByRole('textbox'), '   ')
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    await screen.findByRole('heading', { name: 'Review' })
    expect(api.callsTo('exam:answer')).toEqual([])
    expect(screen.getAllByText('Unanswered')).toHaveLength(4)
  })

  it('an unchanged or emptied draft sends nothing and keeps the saved answer', async () => {
    const { user, api } = await start(freeExam(2))
    await screen.findByText('Q3?')
    await user.click(trigger())
    await user.click(options()[0])
    await screen.findByText('Q1?')
    // Unchanged: leave with the navigator.
    await user.click(trigger())
    await user.click(options()[1])
    await screen.findByText('Q2?')
    // Emptied: leave with Finish.
    await user.clear(screen.getByRole('textbox'))
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    await screen.findByRole('heading', { name: 'Review' })
    expect(api.callsTo('exam:answer')).toEqual([])
    expect(screen.getByText('A2')).toBeTruthy()
  })
})

describe('Review step focus and flag requests', () => {
  it('Enter to save the last answer, then Enter again, does not submit', async () => {
    const { user, api } = await start(exam(2, 1))
    await screen.findByText('Q2?')
    await user.keyboard('1{Enter}')
    const heading = await screen.findByRole('heading', { name: 'Review' })
    expect(document.activeElement).toBe(heading)
    await user.keyboard('{Enter}')
    expect(api.callsTo('exam:submit')).toEqual([])
    expect(screen.getByRole('heading', { name: 'Review' })).toBeTruthy()
  })

  it('ignores flag toggles while one is being stored, and a failure restores the value before it', async () => {
    let fail: (e: Error) => void = () => undefined
    const { user, api } = await start(exam(3, 0), {
      'exam:flag': () => new Promise((_, reject) => (fail = reject))
    })
    await screen.findByText('Q1?')
    const toggle = screen.getByRole('button', { name: /Come back to this/ })
    await user.click(toggle)
    await user.click(toggle)
    await user.click(toggle)
    expect(api.callsTo('exam:flag')).toEqual([['exam-1', 0, true]])
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    await act(async () => fail(new Error('Database is locked')))
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(await screen.findByText('Database is locked')).toBeTruthy()
  })
})

describe('Reviewing a finished exam and disputing answers', () => {
  /** A finished exam: question 1 free text marked wrong (disputable), question 2 multiple choice marked correct. */
  const mixed = (over: Partial<ExamDetail> = {}, q1: Partial<ExamResult> = {}): ExamDetail => {
    const f = finished(exam(2, 2, (q) => (q.position === 0 ? { kind: 'free', choices: null, answer: 'in 1918' } : {})))
    f.score = 1
    f.results![0] = {
      ...f.results![0],
      learner_answer: 'in 1918',
      verdict: 'wrong',
      reason: 'Not the right year.',
      disputable: true,
      ...q1
    }
    return { ...f, ...over }
  }
  const openPast = async (detail: ExamDetail, stubs: ApiStubs = {}) => {
    const user = userEvent.setup()
    const api = stubApi({ 'exam:list': () => [detail], 'exam:get': () => detail, 'decks:list': () => [deck()], 'decks:stats': () => ({}), ...stubs })
    render(<ExamScreen nav={() => undefined} calibrated />)
    await user.click(await screen.findByRole('button', { name: 'Open' }))
    await screen.findByText('Exam results')
    return { user, api }
  }
  const panel = () => document.querySelector('.exam-reviewed') as HTMLElement

  it('steps through every question with the answer, verdict, reason and correct answer, by Next and the navigator', async () => {
    const { user } = await openPast(mixed())
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    expect(screen.getByRole('heading', { name: 'Exam review' })).toBeTruthy()
    expect(trigger().textContent).toMatch(/Question 1 of 2/)
    // The bar follows the position in the review: question 1 of 2 is half way.
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(fill()).toBe('50%')
    const one = within(panel())
    expect(one.getByText('Q1?')).toBeTruthy()
    expect(one.getByText('in 1918')).toBeTruthy()
    expect(one.getByText('Wrong')).toBeTruthy()
    expect(one.getByText('Not the right year.')).toBeTruthy()
    expect(one.getByText('1945')).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Next/ }))
    expect(trigger().textContent).toMatch(/Question 2 of 2/)
    expect(fill()).toBe('100%')
    // Multiple choice: the chosen (and here correct) option is marked; nothing can be chosen.
    expect(panel().querySelector('.mcq-choice.correct.chosen')?.textContent).toMatch(/1945 · your answer · correct answer/)
    await user.click(trigger())
    await user.click(options()[0])
    expect(trigger().textContent).toMatch(/Question 1 of 2/)
    await user.click(screen.getByRole('button', { name: /^Back to results/ }))
    expect(await screen.findByText('Exam results')).toBeTruthy()
  })

  it('shows an unanswered question as a muted "not answered" (not wrong) in the results and the review; it still scores wrong', async () => {
    const detail = mixed({}, { learner_answer: null, answer: null, answered: false, verdict: 'wrong', reason: 'not answered', disputable: false })
    detail.answered = 1
    const { user } = await openPast(detail)
    const first = within(document.querySelectorAll('.exam-results > li')[0] as HTMLElement)
    const badge = first.getAllByText('Not answered').find((el) => el.classList.contains('badge'))!
    expect(badge.classList.contains('muted')).toBe(true)
    expect(first.queryByText('Wrong')).toBeNull()
    expect(screen.getByText(/1 \/ 2/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    const one = within(panel())
    expect(one.getAllByText('Not answered').some((el) => el.classList.contains('badge') && el.classList.contains('muted'))).toBe(true)
    expect(one.queryByText('Wrong')).toBeNull()
    expect(screen.getByText('Score 1 / 2')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dispute' })).toBeNull()
  })

  it('leaves out an empty Reason in the results and the review', async () => {
    const { user } = await openPast(mixed({}, { reason: '' }))
    const first = document.querySelectorAll('.exam-results > li')[0] as HTMLElement
    expect(within(first).queryByText('Reason')).toBeNull()
    expect(within(document.querySelectorAll('.exam-results > li')[1] as HTMLElement).getByText('Reason')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    expect(within(panel()).queryByText('Reason')).toBeNull()
  })

  it('offers Dispute on a marked free-text answer only, never on multiple choice', async () => {
    const { user } = await openPast(mixed())
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    expect(screen.getByRole('button', { name: 'Dispute' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /^Next/ }))
    expect(screen.queryByRole('button', { name: 'Dispute' })).toBeNull()
    expect(screen.getByText(/can't be disputed/)).toBeTruthy()
  })

  it('Dispute opens the appeal chat on the exam answer; closing it shows the question as the appeal left it', async () => {
    const before = mixed()
    const after = mixed({ score: 2, adjusted: true }, { verdict: 'correct', adjusted_from: 'wrong', reason: 'The marker misread it.' })
    let current = before
    const { user, api } = await openPast(before, {
      'exam:get': () => current,
      'appeals:openExam': () => ({ id: 'appeal-1' }),
      'appeals:get': () => ({ id: 'appeal-1', transcript: [], proposal: null, closed_at: null }),
      'appeals:context': () => ({
        card: { question: 'Q1?', answer: '1945' },
        mark: { source: 'exam', learner_answer: 'in 1918', verdict: 'wrong', subtype: null, reason: 'Not the right year.', results: {} },
        old: null
      })
    })
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    await user.click(screen.getByRole('button', { name: 'Dispute' }))
    expect(await screen.findByRole('heading', { name: 'Dispute a mark' })).toBeTruthy()
    expect(api.callsTo('appeals:openExam')).toEqual([['exam-1', 0]])
    expect(await screen.findByText('Your exam answer')).toBeTruthy()
    expect(screen.getByText('in 1918')).toBeTruthy()
    current = after
    await user.click(screen.getByRole('button', { name: /Close/ }))
    expect(await screen.findByRole('heading', { name: 'Exam review' })).toBeTruthy()
    expect(trigger().textContent).toMatch(/Question 1 of 2/)
    const one = within(panel())
    expect(one.getByText('Correct')).toBeTruthy()
    expect(one.getByText('Adjusted')).toBeTruthy()
    expect(one.getByText('The marker misread it.')).toBeTruthy()
    expect(screen.getByText('Score 2 / 2 · adjusted')).toBeTruthy()
  })

  it('shows an error and stays in the review when the dispute is refused', async () => {
    const { user } = await openPast(mixed(), { 'appeals:openExam': () => ipcError('This card has been deleted') })
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    await user.click(screen.getByRole('button', { name: 'Dispute' }))
    expect(await screen.findByText(/This card has been deleted/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Exam review' })).toBeTruthy()
  })

  it('shows an adjusted score on the results and in the past exams list', async () => {
    const detail = mixed({ score: 2, adjusted: true }, { verdict: 'correct', adjusted_from: 'wrong' })
    const user = userEvent.setup()
    stubApi({ 'exam:list': () => [detail], 'exam:get': () => detail, 'decks:list': () => [deck()], 'decks:stats': () => ({}) })
    render(<ExamScreen nav={() => undefined} calibrated />)
    expect(await screen.findByText('2 / 2 · adjusted')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await screen.findByText('Exam results')
    expect(document.querySelector('.exam-score')?.textContent).toBe('2 / 2 · adjusted')
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Adjusted')).toBeTruthy()
  })
})

describe('Keyboard use in exams', () => {
  /** A finished 3-question exam; question 1 is a marked free-text answer that can be disputed. */
  const three = (): ExamDetail => {
    const f = finished(exam(3, 3, (q) => (q.position === 0 ? { kind: 'free', choices: null, answer: 'in 1918' } : {})))
    f.results![0] = { ...f.results![0], learner_answer: 'in 1918', verdict: 'wrong', reason: 'Not the right year.', disputable: true }
    return f
  }
  const openReview = async (detail: ExamDetail, stubs: ApiStubs = {}) => {
    const user = userEvent.setup()
    const api = stubApi({ 'exam:list': () => [detail], 'exam:get': () => detail, 'decks:list': () => [deck()], 'decks:stats': () => ({}), ...stubs })
    render(<ExamScreen nav={() => undefined} calibrated />)
    await user.click(await screen.findByRole('button', { name: 'Open' }))
    await screen.findByText('Exam results')
    await user.click(screen.getByRole('button', { name: 'Review questions' }))
    return { user, api }
  }
  const heading = (q: string) => screen.getByRole('heading', { name: q, level: 2 })

  it('setup opens with focus on Start exam; results open on Back, with Review questions before it', async () => {
    const detail = finished(exam(2, 2))
    const user = userEvent.setup()
    stubApi({ 'exam:list': () => [detail], 'exam:get': () => detail, 'decks:list': () => [deck()], 'decks:stats': () => ({}) })
    render(<ExamScreen nav={() => undefined} calibrated />)
    expect(document.activeElement).toBe(await screen.findByRole('button', { name: /Start exam/ }))
    // The past exams' Open buttons are reachable with Tab.
    const open = await screen.findByRole('button', { name: 'Open' })
    for (let k = 0; k < 6 && document.activeElement !== open; k++) await user.tab()
    expect(document.activeElement).toBe(open)
    await user.keyboard('{Enter}')
    await screen.findByText('Exam results')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Back/ }))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Review questions' }))
  })

  it('in review, → and ← move between questions with focus on the question heading; Esc goes back to the results', async () => {
    const { user } = await openReview(three())
    expect(document.activeElement).toBe(heading('Q1?'))
    await user.keyboard('{ArrowRight}')
    expect(trigger().textContent).toMatch(/Question 2 of 3/)
    expect(document.activeElement).toBe(heading('Q2?'))
    await user.keyboard('{ArrowRight}')
    expect(trigger().textContent).toMatch(/Question 3 of 3/)
    expect(document.activeElement).toBe(heading('Q3?'))
    await user.keyboard('{ArrowRight}')
    expect(trigger().textContent).toMatch(/Question 3 of 3/)
    await user.keyboard('{ArrowLeft}')
    expect(trigger().textContent).toMatch(/Question 2 of 3/)
    expect(document.activeElement).toBe(heading('Q2?'))
    await user.keyboard('{Escape}')
    expect(await screen.findByText('Exam results')).toBeTruthy()
  })

  it('in review, Previous, Next and the navigator also put focus on the question heading', async () => {
    const { user } = await openReview(three())
    await user.click(screen.getByRole('button', { name: /^Next/ }))
    expect(document.activeElement).toBe(heading('Q2?'))
    await user.click(screen.getByRole('button', { name: /^Previous/ }))
    expect(document.activeElement).toBe(heading('Q1?'))
    await user.click(trigger())
    await user.click(options()[2])
    expect(document.activeElement).toBe(heading('Q3?'))
  })

  it('in review, ← and → leave the open question list alone', async () => {
    const { user } = await openReview(three())
    await user.click(trigger())
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('listbox', { name: 'Questions' })).toBeTruthy()
    expect(trigger().textContent).toMatch(/Question 1 of 3/)
  })

  it('Tab to Dispute, Enter, then Esc in the dispute: the same question with focus on Dispute', async () => {
    const detail = three()
    const { user, api } = await openReview(detail, {
      'appeals:openExam': () => ({ id: 'appeal-1' }),
      'appeals:get': () => ({ id: 'appeal-1', transcript: [], proposal: null, closed_at: null }),
      'appeals:context': () => ({ card: null, mark: null, old: null })
    })
    const dispute = screen.getByRole('button', { name: 'Dispute' })
    for (let k = 0; k < 6 && document.activeElement !== dispute; k++) await user.tab()
    expect(document.activeElement).toBe(dispute)
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('heading', { name: 'Dispute a mark' })).toBeTruthy()
    expect(api.callsTo('appeals:openExam')).toEqual([['exam-1', 0]])
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('heading', { name: 'Exam review' })).toBeTruthy()
    expect(trigger().textContent).toMatch(/Question 1 of 3/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Dispute' }))
    // Moving on puts focus on the question heading again.
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(heading('Q2?'))
  })

  it('the submit confirmation takes focus; Esc cancels it with focus back on Submit exam', async () => {
    const { user, api } = await start(exam(3, 1))
    await screen.findByText('Q2?')
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    const submit = screen.getByRole('button', { name: 'Submit exam' })
    submit.focus()
    await user.keyboard('{Enter}')
    const confirm = document.querySelector('.confirm') as HTMLElement
    expect(confirm.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: 'Cancel' }))
    await user.keyboard('{Escape}')
    expect(document.querySelector('.confirm')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Submit exam' }))
    expect(api.callsTo('exam:submit')).toEqual([])
    // Enter, Enter never submits: the second lands on Cancel.
    await user.keyboard('{Enter}')
    await user.keyboard('{Enter}')
    expect(document.querySelector('.confirm')).toBeNull()
    expect(api.callsTo('exam:submit')).toEqual([])
    // Tab reaches the confirming button.
    await user.keyboard('{Enter}')
    await user.tab()
    await user.keyboard('{Enter}')
    await screen.findByRole('heading', { name: 'Marking' })
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
  })

  it('Submit exam reports the confirmation it opens, and Esc on it cancels with focus staying there', async () => {
    const { user, api } = await start(exam(3, 1))
    await screen.findByText('Q2?')
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    const submit = screen.getByRole('button', { name: 'Submit exam' })
    expect(submit.getAttribute('aria-expanded')).toBe('false')
    expect(submit.hasAttribute('aria-controls')).toBe(false)
    submit.focus()
    await user.keyboard('{Enter}')
    const confirm = document.querySelector('.confirm') as HTMLElement
    expect(submit.getAttribute('aria-expanded')).toBe('true')
    const controlled = document.getElementById(submit.getAttribute('aria-controls')!)
    expect(controlled?.contains(confirm)).toBe(true)
    // Back on the trigger, Esc still cancels.
    submit.focus()
    await user.keyboard('{Escape}')
    expect(document.querySelector('.confirm')).toBeNull()
    expect(document.activeElement).toBe(submit)
    expect(submit.getAttribute('aria-expanded')).toBe('false')
    expect(api.callsTo('exam:submit')).toEqual([])
  })

  it('Submit exam has no expanded state when there is nothing to confirm', async () => {
    await start(exam(2, 2))
    const submit = await screen.findByRole('button', { name: 'Submit exam' })
    expect(submit.hasAttribute('aria-expanded')).toBe(false)
  })

  it('time running out with the confirmation open submits exactly once', async () => {
    const detail = { ...exam(3, 1), deadline: new Date(Date.now() + 1200).toISOString(), time_limit_ms: 60_000 }
    const { user, api } = await start(detail)
    await screen.findByText('Q2?')
    await user.click(screen.getByRole('button', { name: 'Finish' }))
    await user.click(screen.getByRole('button', { name: 'Submit exam' }))
    expect(document.querySelector('.confirm')).not.toBeNull()
    expect(await screen.findByRole('heading', { name: 'Marking' }, { timeout: 3000 })).toBeTruthy()
    // Give any second submit (the confirmation's, a second timer tick) the chance to happen.
    await act(() => new Promise((r) => setTimeout(r, 600)))
    expect(api.callsTo('exam:submit')).toEqual([['exam-1']])
  })
})

describe('reasonText', () => {
  it('capitalises the reason, prefers a failed mark’s error, and is null when there is nothing to say', () => {
    expect(reasonText({ verdict: 'wrong', mark_error: null, reason: 'chose "1918"' })).toBe('Chose "1918"')
    expect(reasonText({ verdict: null, mark_error: 'jev is down', reason: 'not marked yet' })).toBe('Jev is down')
    expect(reasonText({ verdict: 'correct', mark_error: null, reason: '' })).toBeNull()
    expect(reasonText({ verdict: 'correct', mark_error: null, reason: '  ' })).toBeNull()
  })
})
