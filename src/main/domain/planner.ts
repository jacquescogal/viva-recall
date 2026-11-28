import { daysBetween } from '@shared/dates'
import { DAILY_LIMIT_MAX, type ExamPlan, type FsrsSettings } from '@shared/types'
import { kindOfState } from './limits'
import { forgetting_curve } from 'ts-fsrs'
import { emptyState, fsrsFor, step, type StoredFsrs } from './scheduler'
import { localDate, localDayStart } from './stats'

/** The projection stops after this many days; a later exam's reviews a day are the mean over these. */
export const PROJECTION_DAYS_MAX = 3650
/** A card shown more often than this in one projected day moves on to the next day (a guard; Good always progresses). */
const SHOWINGS_PER_DAY_MAX = 20
const HARD = 2
const GOOD = 3
const REVIEW = 2
const DAY = 86_400_000

export interface PlanCard {
  /** The card's FSRS state, its `due` being the effective due date (a burial's end when later). */
  state: StoredFsrs
  /** The desired retention the card is scheduled with (its deck's override, inherited, or the global setting). */
  desiredRetention: number
}

export interface PlanInput {
  /** The plan's cards (ready, unsuspended) in due order; new cards are started in this order. */
  cards: PlanCard[]
  now: Date
  /** The renderer's `getTimezoneOffset()`, as the daily limits use it. */
  tz: number
  /** Local YYYY-MM-DD. */
  examDate: string
  bufferDays: number
  /** The deck's daily new-card limit now. */
  currentNewPerDay: number
  /** New cards started today in the deck and its subdecks (they count against today's allowance). */
  newStartedToday: number
  /** The global maximum interval, in days. */
  maximumInterval: number
}

const isNew = (s: StoredFsrs) => kindOfState(s.state) === 'new'

/**
 * Cards that follow the same projected path: same schedule, same desired retention. Every showing is rated Good with
 * fuzz off, so such cards stay together, and the projection steps each group once (`count` is how many cards it
 * stands for). The schedule is kept as numbers; `stored` is the full state while the cards aren't in the Review state
 * (new and learning steps go through the scheduler's `step()`), null once they are.
 */
interface Group {
  count: number
  retention: number
  state: number
  stability: number
  difficulty: number
  dueMs: number
  /** null when never reviewed. */
  lastMs: number | null
  stored: StoredFsrs | null
}

function groupOf(s: StoredFsrs, retention: number, count: number): Group {
  return {
    count,
    retention,
    state: s.state,
    stability: s.stability,
    difficulty: s.difficulty,
    dueMs: Date.parse(s.due),
    lastMs: s.last_review ? Date.parse(s.last_review) : null,
    stored: s.state === REVIEW ? null : s
  }
}

/**
 * The given cards as groups. Cards being learned or relearned with the same state and retention share one; review
 * cards get one each, since their schedules rarely match and keying them costs more than stepping them.
 */
function groupCards(cards: PlanCard[]): Group[] {
  const out: Group[] = []
  const learning = new Map<string, Group>()
  for (const c of cards) {
    const s = c.state
    if (s.state === REVIEW) {
      out.push(groupOf(s, c.desiredRetention, 1))
      continue
    }
    const key = `${c.desiredRetention}|${JSON.stringify(s)}`
    const g = learning.get(key)
    if (g) g.count++
    else {
      const n = groupOf(s, c.desiredRetention, 1)
      learning.set(key, n)
      out.push(n)
    }
  }
  return out
}

/**
 * Mean predicted recall at `atMs` over `total` cards, as the scheduler's `get_retrievability` gives it: whole days
 * since the last review on the forgetting curve; never-reviewed cards (and cards not in `groups`) count 0.
 */
function meanRecall(groups: Group[], total: number, atMs: number): number | null {
  if (!total) return null
  let sum = 0
  for (const g of groups) {
    if (kindOfState(g.state) === 'new' || g.lastMs === null) continue
    const elapsed = Math.max(Math.floor((atMs - g.lastMs) / DAY), 0)
    sum += g.count * forgetting_curve(elapsed, +g.stability.toFixed(8))
  }
  return sum / total
}

/**
 * Advice for an exam date: pure and deterministic (no clock, no randomness). Days are local days from `tz`, as the
 * daily limits count them, with today's offset applied to every later day too. For an upcoming exam, new cards are
 * started at the needed rate in order and every card due is shown and rated Good with the scheduler (fuzz off) until
 * the day before the exam; the showings give the reviews a day and the projected schedules the recall at the start
 * of the exam day.
 */
export function planExam(input: PlanInput): ExamPlan {
  const { cards, now, tz, examDate, bufferDays, currentNewPerDay, newStartedToday, maximumInterval } = input
  const today = localDate(now, tz)
  const daysLeft = daysBetween(today, examDate)
  const status: ExamPlan['status'] = daysLeft > 0 ? 'upcoming' : daysLeft === 0 ? 'today' : 'passed'
  const unstarted = cards.filter((c) => isNew(c.state)).length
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
      predictedRecall: meanRecall(groupCards(cards), cards.length, now.getTime())
    }
  }

  const startDays = Math.max(1, daysLeft - bufferDays)
  const needed = unstarted ? Math.min(DAILY_LIMIT_MAX, Math.ceil((unstarted + newStartedToday) / startDays)) : 0
  const { showings, groups, days } = project(input, daysLeft, needed)

  return {
    ...base,
    startDays,
    insideBuffer: daysLeft <= bufferDays,
    neededNewPerDay: needed,
    suggestedNewPerDay: unstarted ? needed : null,
    meetsCurrentLimit: currentNewPerDay >= needed,
    expectedReviewsPerDay: showings / days,
    predictedRecall: meanRecall(groups, cards.length, localDayStart(examDate, tz))
  }

  /** Projects the days before the exam (at most PROJECTION_DAYS_MAX); returns the showings and every group's end state. */
  function project(input: PlanInput, daysLeft: number, needed: number): { showings: number; groups: Group[]; days: number } {
    const params = new Map<number, FsrsSettings>()
    const paramsFor = (desiredRetention: number): FsrsSettings => {
      let p = params.get(desiredRetention)
      if (!p) params.set(desiredRetention, (p = { desiredRetention, maximumInterval, enableFuzz: false }))
      return p
    }
    const days = Math.min(daysLeft, PROJECTION_DAYS_MAX)
    const nowMs = now.getTime()
    // With a fixed offset, local day k starts exactly k days after today's start.
    const day0 = localDayStart(today, tz)
    const dayOf = (ms: number) => Math.max(0, Math.floor((ms - day0) / DAY))
    const buckets: Group[][] = Array.from({ length: days }, () => [])
    const groups = groupCards(input.cards.filter((c) => !isNew(c.state)))
    for (const g of groups) {
      const d = dayOf(g.dueMs)
      if (d < days) buckets[d].push(g)
    }
    // Retentions of the new cards, in the order they are started.
    const waiting = input.cards.filter((c) => isNew(c.state)).map((c) => c.desiredRetention)

    /** One Good rating at `at`. The Review state is stepped here with the scheduler's own formulas, as `step()` does. */
    const rate = (g: Group, at: number): void => {
      if (g.state !== REVIEW || g.stored) {
        const after = step(g.stored!, GOOD, new Date(at), paramsFor(g.retention))
        Object.assign(g, groupOf(after, g.retention, g.count))
        return
      }
      const f = fsrsFor(paramsFor(g.retention))
      // ts-fsrs counts elapsed days between UTC calendar dates.
      const elapsed = g.lastMs === null ? 0 : Math.floor(at / DAY) - Math.floor(g.lastMs / DAY)
      const r = forgetting_curve(elapsed, g.stability)
      const hardS = f.next_recall_stability(g.difficulty, g.stability, r, HARD)
      const goodS = f.next_recall_stability(g.difficulty, g.stability, r, GOOD)
      // Hard < Good by a day at least, as the library keeps them; then `step()`'s hard cap.
      const good = f.next_interval(goodS, elapsed)
      const hard = Math.min(f.next_interval(hardS, elapsed), good)
      let goodIvl = Math.max(good, hard + 1)
      if (goodIvl > maximumInterval) goodIvl = maximumInterval
      g.difficulty = f.next_difficulty(g.difficulty, GOOD)
      g.stability = goodS
      g.lastMs = at
      g.dueMs = at + goodIvl * DAY
    }

    let showings = 0
    let nextNew = 0
    for (let k = 0; k < days; k++) {
      const start = Math.max(day0 + k * DAY, nowMs)
      const quota = k === 0 ? Math.max(0, needed - newStartedToday) : needed
      const work = buckets[k]
      // Today's new cards, one group per desired retention.
      const fresh = new Map<number, Group>()
      for (let n = 0; n < quota && nextNew < waiting.length; n++) {
        const retention = waiting[nextNew++]
        const g = fresh.get(retention)
        if (g) g.count++
        else fresh.set(retention, groupOf(emptyState(new Date(start)), retention, 1))
      }
      for (const g of fresh.values()) {
        groups.push(g)
        work.push(g)
      }
      const shown = new Map<Group, number>()
      for (let w = 0; w < work.length; w++) {
        const g = work[w]
        rate(g, kindOfState(g.state) === 'new' ? start : Math.max(g.dueMs, start))
        showings += g.count
        const times = (shown.get(g) ?? 0) + 1
        shown.set(g, times)
        const d = Math.max(dayOf(g.dueMs), times >= SHOWINGS_PER_DAY_MAX ? k + 1 : k)
        if (d === k) work.push(g)
        else if (d < days) buckets[d].push(g)
      }
      buckets[k] = []
    }
    return { showings, groups, days }
  }
}
