import { describe, expect, it } from 'vitest'
import type { ExamDetail } from '@shared/types'
import {
  autoFinish,
  countdownWarning,
  deckLabel,
  deckTitle,
  enterSubmits,
  formatCountdown,
  listMove,
  nextUnanswered,
  parseExamSetup,
  remainingMs,
  replyAction,
  resumePosition,
  snippet,
  submitConfirmText
} from './exam'

describe('parseExamSetup', () => {
  it('takes 10 questions and no limit', () => {
    expect(parseExamSetup('10', '')).toEqual({ ok: true, size: 10, timeLimitMs: null })
    expect(parseExamSetup(' 10 ', '  ')).toEqual({ ok: true, size: 10, timeLimitMs: null })
  })
  it('turns minutes into milliseconds', () => {
    expect(parseExamSetup('5', '15')).toEqual({ ok: true, size: 5, timeLimitMs: 15 * 60_000 })
  })
  it('refuses bad counts and limits', () => {
    for (const s of ['0', '-1', '2.5', 'ten', '', '501']) expect(parseExamSetup(s, '').ok).toBe(false)
    for (const l of ['0', '1.5', 'x', '601']) expect(parseExamSetup('10', l).ok).toBe(false)
    expect(parseExamSetup('0', '')).toMatchObject({ error: expect.stringMatching(/whole number from 1 to 500/) })
  })
})

describe('countdown', () => {
  const deadline = '2026-11-25T10:05:00.000Z'
  const at = (iso: string) => Date.parse(iso)
  it('counts down to the deadline and stops at zero', () => {
    expect(remainingMs(null, 0)).toBeNull()
    expect(remainingMs(deadline, at('2026-11-25T10:00:00Z'))).toBe(300_000)
    expect(remainingMs(deadline, at('2026-11-25T10:06:00Z'))).toBe(0)
  })
  it('formats minutes and hours, rounding up', () => {
    expect(formatCountdown(300_000)).toBe('5:00')
    expect(formatCountdown(299_001)).toBe('5:00')
    expect(formatCountdown(61_000)).toBe('1:01')
    expect(formatCountdown(500)).toBe('0:01')
    expect(formatCountdown(0)).toBe('0:00')
    expect(formatCountdown(3_600_000 + 65_000)).toBe('1:01:05')
  })
  it('warns in the last minute', () => {
    expect(countdownWarning(61_000)).toBe(false)
    expect(countdownWarning(60_000)).toBe(true)
  })
})

describe('next question', () => {
  it('moves to the next unanswered question, wrapping round, and the skipped one last', () => {
    expect(nextUnanswered([true, false, false], 0)).toBe(1)
    expect(nextUnanswered([false, true, false], 2)).toBe(0)
    expect(nextUnanswered([true, false, true], 1)).toBe(1)
    expect(nextUnanswered([true, true], 0)).toBeNull()
    expect(nextUnanswered([], -1)).toBeNull()
  })
  it('resumes at the first unanswered question', () => {
    const q = (answered: boolean) => ({ answered }) as ExamDetail['questions'][number]
    expect(resumePosition({ questions: [q(true), q(false), q(false)] })).toBe(1)
    expect(resumePosition({ questions: [q(true)] })).toBeNull()
  })
})

describe('replyAction', () => {
  const exam = { id: 'e1' } as ExamDetail
  it('a saved answer moves to the next unanswered question, and the last one opens the review step', () => {
    expect(replyAction({ kind: 'recorded', answered: 1, size: 10 }, Array(10).fill(false), 0)).toEqual({ kind: 'next', position: 1 })
    expect(replyAction({ kind: 'recorded', answered: 2, size: 3 }, [false, true, false], 2)).toEqual({ kind: 'next', position: 0 })
    expect(replyAction({ kind: 'recorded', answered: 3, size: 3 }, [true, true, false], 2)).toEqual({ kind: 'review' })
    // Re-saving an answered question when none is left unanswered.
    expect(replyAction({ kind: 'recorded', answered: 2, size: 2 }, [true, true], 0)).toEqual({ kind: 'review' })
  })
  it('time up submits the exam', () => {
    expect(replyAction({ kind: 'time_up', exam }, [false], 0)).toEqual({ kind: 'time_up', exam })
  })
})

describe('enterSubmits', () => {
  const idle = { busy: false, finishing: false }
  it('saves when nothing else is going on', () => {
    expect(enterSubmits(idle)).toBe(true)
  })
  it('does not save while saving or finishing', () => {
    expect(enterSubmits({ ...idle, busy: true })).toBe(false)
    expect(enterSubmits({ ...idle, finishing: true })).toBe(false)
  })
})

describe('snippet', () => {
  it('keeps short text, flattening whitespace', () => {
    expect(snippet('  What is\n the  cell? ')).toBe('What is the cell?')
  })
  it('cuts long text with an ellipsis', () => {
    expect(snippet('abcdefghij', 6)).toBe('abcde…')
  })
})

describe('submitConfirmText', () => {
  it('submits straight away when everything is answered and nothing flagged', () => {
    expect(submitConfirmText(0, 0)).toBeNull()
  })
  it('counts unanswered and flagged questions', () => {
    expect(submitConfirmText(2, 1)).toBe('Submit the exam? 2 unanswered questions will count as wrong. 1 question is flagged to come back to.')
    expect(submitConfirmText(1, 0)).toBe('Submit the exam? 1 unanswered question will count as wrong.')
    expect(submitConfirmText(0, 3)).toBe('Submit the exam? 3 questions are flagged to come back to.')
  })
})

describe('listMove', () => {
  it('moves with the arrows, Home and End, clamped', () => {
    expect(listMove(5, 0, 'ArrowDown')).toBe(1)
    expect(listMove(5, 4, 'ArrowDown')).toBe(4)
    expect(listMove(5, 0, 'ArrowUp')).toBe(0)
    expect(listMove(5, 2, 'Home')).toBe(0)
    expect(listMove(5, 2, 'End')).toBe(4)
    expect(listMove(5, 2, 'a')).toBeNull()
    expect(listMove(0, 0, 'ArrowDown')).toBeNull()
  })
})

describe('autoFinish', () => {
  const zero = { remaining: 0, finishing: false, finishFailed: false }
  it('finishes at zero', () => {
    expect(autoFinish(zero)).toBe(true)
  })
  it('waits while time is left or there is no limit', () => {
    expect(autoFinish({ ...zero, remaining: 1 })).toBe(false)
    expect(autoFinish({ ...zero, remaining: null })).toBe(false)
  })
  it('does not start a second finish, nor retry a failed one by itself', () => {
    expect(autoFinish({ ...zero, finishing: true })).toBe(false)
    expect(autoFinish({ ...zero, finishFailed: true })).toBe(false)
  })
})

describe('deckLabel', () => {
  it('names the decks, or all decks', () => {
    expect(deckLabel([])).toBe('All decks')
    expect(deckLabel([{ name: 'Economics' }, { name: 'Physics / Waves' }])).toBe('Economics, Physics / Waves')
  })
  it('shortens deep paths, keeping them whole in the title', () => {
    expect(deckLabel([{ name: 'A / B / C / D' }, { name: 'E' }])).toBe('… / B / C / D, E')
    expect(deckTitle([{ name: 'A / B / C / D' }, { name: 'E' }])).toBe('A / B / C / D, E')
    expect(deckTitle([])).toBe('All decks')
  })
})
