import { daysBetween } from '@shared/dates'
import { DAILY_LIMIT_MAX, type ExamPlan, type FsrsSettings } from '@shared/types'
import { kindOfState } from '../domain/limits'
import { PROJECTION_DAYS_MAX, type PlanInput } from '../domain/planner'
import { fromStored, fsrsFor, step, type StoredFsrs } from '../domain/scheduler'
import { localDate, localDayStart } from '../domain/stats'

/**
 * Tests only: the planner's first, straightforward projection, one card at a time through the scheduler's `step()`
 * and `get_retrievability()`. `planExam` must give the same plan; this is what it is checked against.
 */
const SHOWINGS_PER_DAY_MAX = 20
const GOOD = 3
const DAY = 86_400_000
const isNew = (s: StoredFsrs) => kindOfState(s.state) === 'new'

export function referencePlanExam(input: PlanInput): ExamPlan {
  const { cards, now, tz, examDate, bufferDays, currentNewPerDay, newStartedToday, maximumInterval } = input
  const today = localDate(now, tz)
  const daysLeft = daysBetween(today, examDate)
  const status: ExamPlan['status'] = daysLeft > 0 ? 'upcoming' : daysLeft === 0 ? 'today' : 'passed'
  const unstarted = cards.filter((c) => isNew(c.state)).length
  const paramsCache = new Map<number, FsrsSettings>()
  const params = (desiredRetention: number): FsrsSettings => {
    let p = paramsCache.get(desiredRetention)
    if (!p) paramsCache.set(desiredRetention, (p = { desiredRetention, maximumInterval, enableFuzz: false }))
    return p
  }
  const recall = (states: StoredFsrs[], at: number): number | null =>
    states.length
      ? states.reduce((sum, s, i) => sum + (isNew(s) ? 0 : fsrsFor(params(cards[i].desiredRetention)).get_retrievability(fromStored(s), new Date(at), false)), 0) /
        states.length
      : null
  const base = { examDate, today, status, daysLeft, bufferDays, cards: cards.length, unstarted, newStartedToday, currentNewPerDay }

  if (status !== 'upcoming') {
    // On or after the exam day: the recall the current schedules predict now.
    return {
      ...base,
      startDays: 0,
      insideBuffer: false,
      neededNewPerDay: null,
      suggestedNewPerDay: null,
      meetsCurrentLimit: null,
      expectedReviewsPerDay: null,
      predictedRecall: recall(
        cards.map((c) => c.state),
        now.getTime()
      )
    }
  }

  const startDays = Math.max(1, daysLeft - bufferDays)
  const needed = unstarted ? Math.min(DAILY_LIMIT_MAX, Math.ceil((unstarted + newStartedToday) / startDays)) : 0

  // Projection. With a fixed offset, local day k starts exactly k days after today's start.
  const days = Math.min(daysLeft, PROJECTION_DAYS_MAX)
  const nowMs = now.getTime()
  const day0 = localDayStart(today, tz)
  const dayOf = (ms: number) => Math.max(0, Math.floor((ms - day0) / DAY))
  const states = cards.map((c) => c.state)
  const buckets: number[][] = Array.from({ length: days }, () => [])
  const waiting: number[] = []
  states.forEach((s, i) => {
    if (isNew(s)) waiting.push(i)
    else {
      const d = dayOf(Date.parse(s.due))
      if (d < days) buckets[d].push(i)
    }
  })
  let showings = 0
  let nextNew = 0
  for (let k = 0; k < days; k++) {
    const start = Math.max(day0 + k * DAY, nowMs)
    const quota = k === 0 ? Math.max(0, needed - newStartedToday) : needed
    const work = buckets[k]
    for (let n = 0; n < quota && nextNew < waiting.length; n++) work.push(waiting[nextNew++])
    const shown = new Map<number, number>()
    for (let w = 0; w < work.length; w++) {
      const i = work[w]
      const s = states[i]
      const at = isNew(s) ? start : Math.max(Date.parse(s.due), start)
      const after = step(s, GOOD, new Date(at), params(cards[i].desiredRetention))
      states[i] = after
      showings++
      const times = (shown.get(i) ?? 0) + 1
      shown.set(i, times)
      const d = Math.max(dayOf(Date.parse(after.due)), times >= SHOWINGS_PER_DAY_MAX ? k + 1 : k)
      if (d === k) work.push(i)
      else if (d < days) buckets[d].push(i)
    }
    buckets[k] = []
  }

  return {
    ...base,
    startDays,
    insideBuffer: daysLeft <= bufferDays,
    neededNewPerDay: needed,
    suggestedNewPerDay: unstarted ? needed : null,
    meetsCurrentLimit: currentNewPerDay >= needed,
    expectedReviewsPerDay: showings / days,
    predictedRecall: recall(states, localDayStart(examDate, tz))
  }
}
