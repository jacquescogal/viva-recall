import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { ExamDetail } from '@shared/types'
import { stubApi } from '../testing/api'
import { deck } from '../testing/fixtures'
import { ExamScreen } from './Exam'

/** A running multiple-choice exam of `size` questions with the first `answered` already answered. */
const exam = (size: number, answered: number): ExamDetail => ({
  id: 'exam-1',
  decks: [],
  size,
  time_limit_ms: null,
  started_at: '2026-01-01T00:00:00.000Z',
  deadline: null,
  finished_at: null,
  score: null,
  answered,
  results: null,
  questions: Array.from({ length: size }, (_, k) => ({
    position: k,
    card_id: `card-${k + 1}`,
    kind: 'mcq' as const,
    question: `Q${k + 1}?`,
    choices: ['1945', '1918'],
    answered: k < answered
  }))
})

const start = async (detail: ExamDetail) => {
  const user = userEvent.setup()
  const api = stubApi({
    'exam:list': () => [],
    'decks:list': () => [deck()],
    'decks:stats': () => ({}),
    'exam:start': () => detail,
    'exam:answer': () => ({ kind: 'recorded', answered: detail.answered + 1, size: detail.size })
  })
  render(<ExamScreen nav={() => undefined} calibrated />)
  await user.click(await screen.findByRole('button', { name: /Start exam/ }))
  return { user, api }
}

const bar = () => screen.getByRole('progressbar', { name: 'Exam progress' })
const fill = () => (bar().querySelector('.session-progress-fill') as HTMLElement).style.width

describe('Exam progress tracker', () => {
  it('shows the shared tracker: answered fill and "Question i of n" beside the bar', async () => {
    await start(exam(12, 2))
    await screen.findByText('Q3?')
    expect(fill()).toBe(`${(2 / 12) * 100}%`)
    expect(screen.getByText('Question 3 of 12', { selector: '.session-progress-text' })).toBeTruthy()
    expect(bar().getAttribute('aria-valuemin')).toBe('0')
    expect(bar().getAttribute('aria-valuemax')).toBe('12')
    expect(bar().getAttribute('aria-valuenow')).toBe('2')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 3 of 12')
    expect(bar().hasAttribute('tabindex')).toBe(false)
  })

  it('advances when an answer is recorded', async () => {
    const { user } = await start(exam(10, 0))
    await screen.findByText('Q1?')
    expect(fill()).toBe('0%')
    expect(bar().getAttribute('aria-valuetext')).toBe('Question 1 of 10')
    await user.keyboard('1')
    await user.keyboard('{Enter}')
    await screen.findByText('Q2?')
    expect(fill()).toBe(`${(1 / 10) * 100}%`)
    expect(bar().getAttribute('aria-valuenow')).toBe('1')
    expect(screen.getByText('Question 2 of 10', { selector: '.session-progress-text' })).toBeTruthy()
  })
})
