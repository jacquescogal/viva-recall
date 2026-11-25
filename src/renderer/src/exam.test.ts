import { describe, expect, it } from 'vitest'
import type { ExamDetail } from '@shared/types'
import { autoFinish, countdownWarning, deckLabel, deckTitle, enterSubmits, formatCountdown, nextUnanswered, parseExamSetup, remainingMs, replyAction, resumePosition } from './exam'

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
  it('a recorded answer moves on without a verdict, and the last one finishes', () => {
    expect(replyAction({ kind: 'recorded', answered: 1, size: 10 }, Array(10).fill(false), 0)).toEqual({ kind: 'next', position: 1 })
    expect(replyAction({ kind: 'recorded', answered: 2, size: 3 }, [false, true, false], 2)).toEqual({ kind: 'next', position: 0 })
    expect(replyAction({ kind: 'recorded', answered: 3, size: 3 }, [true, true, false], 2)).toEqual({ kind: 'finish' })
  })
  it('time up shows the results; a marker error stays on the question', () => {
    expect(replyAction({ kind: 'time_up', exam }, [false], 0)).toEqual({ kind: 'results', exam })
    expect(replyAction({ kind: 'marker_error', message: 'Jev is down' }, [false], 0)).toEqual({ kind: 'error', message: 'Jev is down' })
  })
})

describe('enterSubmits', () => {
  const idle = { confirming: false, busy: false, finishing: false }
  it('submits when nothing else is going on', () => {
    expect(enterSubmits(idle)).toBe(true)
  })
  it('does not submit while the End-exam confirmation is open', () => {
    expect(enterSubmits({ ...idle, confirming: true })).toBe(false)
  })
  it('does not submit while saving or finishing', () => {
    expect(enterSubmits({ ...idle, busy: true })).toBe(false)
    expect(enterSubmits({ ...idle, finishing: true })).toBe(false)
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
