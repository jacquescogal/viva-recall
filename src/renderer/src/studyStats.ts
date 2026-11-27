import type { DailyLimits, Deck, Grade, HeldBack, PerCardTime, Verdict, VerdictSubtype } from '@shared/types'
import { addDays } from '@shared/dates'

/** Whole minutes, or "under a minute". */
export function fmtDuration(ms: number): string {
  if (ms < 60_000) return 'under a minute'
  return `${Math.round(ms / 60_000)} min`
}

/** "~9 min" for a number of cards, using the per-card time. */
export const estimateText = (count: number, perCard: PerCardTime) => {
  const t = fmtDuration(count * perCard.ms)
  return t.startsWith('under') ? t : `~${t}`
}

// ---------- daily limits ----------

/** Due cards the daily limits hold back today, new and reviews together. */
export const heldBackTotal = (h: HeldBack) => h.new + h.review

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "470 new cards", "12 reviews" or "470 new cards and 12 reviews"; empty when nothing is held back. */
export function heldBackText(h: HeldBack): string {
  const parts = [h.new ? plural(h.new, 'new card', 'new cards') : '', h.review ? plural(h.review, 'review', 'reviews') : '']
  return parts.filter(Boolean).join(' and ')
}

/**
 * Which daily limits apply to a selection, in plain words, matching how the queue limits a card: by its own deck and
 * each deck above it up to the highest selected one (every deck above it when nothing is selected).
 * - One deck: its own limit (`limits`, its override else the Settings default; figures left out when unknown). A
 *   subdeck studied alone uses its own. With subdecks, its limit covers them combined and each keeps its own too.
 * - Several decks: each has its own, which also covers its subdecks, and each subdeck's own applies too.
 * - None (all decks): each deck has its own, and a parent's also covers its subdecks.
 */
export function limitScopeText(
  selected: string[],
  decks: Pick<Deck, 'id' | 'name' | 'parent_id'>[],
  limits?: DailyLimits
): string {
  if (selected.length > 1) {
    // True for every multi-selection: a card is limited by its own deck and each deck above it up to the selected one.
    return "Each selected deck has its own daily limit, which also covers its subdecks; each subdeck's own limit applies too."
  }
  const deck = selected.length === 1 ? decks.find((d) => d.id === selected[0]) : undefined
  if (!deck) return "Each deck has its own daily limit, and a parent deck's limit also covers its subdecks."
  const figures = limits
    ? ` (${plural(limits.newPerDay, 'new card', 'new cards')} and ${plural(limits.reviewsPerDay, 'review', 'reviews')} a day)`
    : ''
  const lead = deck.parent_id ? `${deck.name}, studied on its own, uses its own daily limit${figures}` : `${deck.name}'s daily limit${figures}`
  const hasSubdecks = decks.some((d) => d.parent_id === deck.id)
  if (!hasSubdecks) return deck.parent_id ? `${lead}.` : `${lead} applies.`
  return `${lead}${deck.parent_id ? ',' : ' is'} shared with its subdecks; each subdeck's own limit also applies to its cards.`
}

/** 0 for an empty day, otherwise 1–4 relative to the busiest day shown. */
export function shade(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as 1 | 2 | 3 | 4
}

/** Weeks of a month, Monday first; null pads days outside the month. */
export function calendarWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number)
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const cells: (string | null)[] = Array(lead).fill(null)
  for (let d = 1; d <= n; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`)
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
}

const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', ...o })
export const fmtDay = (date: string) => fmt(date, { weekday: 'short', day: 'numeric', month: 'short' })
export const fmtMonth = (month: string) => fmt(`${month}-01`, { month: 'long', year: 'numeric' })

export const pct = (x: number) => `${Math.round(x * 100)}%`

/**
 * Rolling retention over the trailing `window` days, for a smoother trend than single days give.
 * Null where the window holds fewer than `min` reviews.
 */
export function rollingRetention(daily: { reviews: number; recalled: number }[], window = 7, min = 3): (number | null)[] {
  return daily.map((_, k) => {
    let reviews = 0
    let recalled = 0
    for (let j = Math.max(0, k - window + 1); j <= k; j++) {
      reviews += daily[j].reviews
      recalled += daily[j].recalled
    }
    return reviews >= min ? recalled / reviews : null
  })
}

/** A month's weeks, dropping weeks that are entirely before `today`. */
export function visibleWeeks(month: string, today: string): (string | null)[][] {
  return calendarWeeks(month).filter((w) => w.some((d) => d !== null && d >= today))
}

/** Week rows the forecast calendar always lays out, so its height is the same for every month. */
export const CALENDAR_ROWS = 6

/**
 * `CALENDAR_ROWS` consecutive Monday-first weeks of dates, from the month's first visible week. Dates
 * outside `month` are the adjacent months' days, shown muted in place of blank padding.
 */
export function paddedWeeks(month: string, today: string): string[][] {
  const first = visibleWeeks(month, today)[0] ?? calendarWeeks(month)[0]
  const lead = first.findIndex((d) => d !== null)
  const monday = addDays(first[lead] as string, -lead)
  return Array.from({ length: CALENDAR_ROWS }, (_, w) => Array.from({ length: 7 }, (_, k) => addDays(monday, w * 7 + k)))
}

// ---------- session summary ----------

export interface SessionEntry {
  cardId: string
  question: string
  /** The marker's verdict for answers it marked; null for multiple-choice answers, manual cards and marker errors. */
  auto: { verdict: Verdict; subtype: VerdictSubtype } | null
  /** Final rating; null if the card was left unrated (e.g. an unsure mark whose appeal was closed). */
  grade: Grade | null
  disputed: boolean
  changedByAppeal: boolean
  /** The card was shown again after being missed earlier in the session. */
  retry?: boolean
}

export interface SessionRecord {
  entries: SessionEntry[]
  startedAt: number
  endedAt: number
  aheadTo: string | null
  deckIds: string[]
  /** Cards buried and suspended from the session (they left it). */
  buried?: number
  suspended?: number
}

/**
 * The final rating after an appeal closes: the live (neither superseded nor undone) log entry for the mark, if any. The outcome
 * changed only if a rating existed before and the card moved between recalled and missed.
 */
export function appealOutcome(
  before: Grade | null,
  log: { mark_id: string | null; superseded_by: string | null; undone_at?: string | null; rating: Grade }[],
  markId: string
): { grade: Grade | null; changed: boolean } {
  // Live: neither replaced nor undone.
  const live = log.find((e) => e.mark_id === markId && e.superseded_by === null && !e.undone_at)
  if (!live) return { grade: before, changed: false }
  return { grade: live.rating, changed: before !== null && before >= 2 !== live.rating >= 2 }
}

export interface SessionSummary {
  /** Distinct cards studied: a card shown again after a miss counts once. */
  reviewed: number
  ms: number
  recalled: number
  missed: number
  verdicts: { correct: number; wrong: number; unsure: number }
  wrongBy: [string, number][]
  disputes: number
  changed: number
  /** Answers given to cards shown again after a miss. */
  retries: number
  /** Each card missed at least once, in study order, with how many times it was retried. */
  missedList: { cardId: string; question: string; retries: number }[]
}

const SUBTYPE_LABEL: Partial<Record<NonNullable<VerdictSubtype>, string>> = {
  incomplete: 'incomplete',
  misconception: 'misconception',
  off_target: 'answers a different question',
  blank: 'blank',
  no_attempt: 'no attempt'
}

export function summarize(s: SessionRecord): SessionSummary {
  const verdicts = { correct: 0, wrong: 0, unsure: 0 }
  const wrong = new Map<string, number>()
  for (const e of s.entries) {
    if (!e.auto) continue
    verdicts[e.auto.verdict]++
    if (e.auto.verdict === 'wrong') {
      const label = (e.auto.subtype && SUBTYPE_LABEL[e.auto.subtype]) || 'other'
      wrong.set(label, (wrong.get(label) ?? 0) + 1)
    }
  }
  // One record per card: a retry entry belongs to the latest first showing of the same card.
  const cards: { cardId: string; question: string; grades: (Grade | null)[]; retries: number }[] = []
  for (const e of s.entries) {
    const card = e.retry ? [...cards].reverse().find((c) => c.cardId === e.cardId) : undefined
    if (card) {
      card.grades.push(e.grade)
      card.retries++
    } else cards.push({ cardId: e.cardId, question: e.question, grades: [e.grade], retries: 0 })
  }
  // A card missed on any attempt counts as missed, even if a retry then recalled it.
  const missed = cards.filter((c) => c.grades.includes(1))
  return {
    reviewed: cards.length,
    ms: Math.max(0, s.endedAt - s.startedAt),
    recalled: cards.filter((c) => !c.grades.includes(1) && c.grades.some((g) => g !== null && g >= 2)).length,
    missed: missed.length,
    verdicts,
    wrongBy: [...wrong.entries()].sort((a, b) => b[1] - a[1]),
    disputes: s.entries.filter((e) => e.disputed).length,
    changed: s.entries.filter((e) => e.changedByAppeal).length,
    retries: s.entries.filter((e) => e.retry).length,
    missedList: missed.map(({ cardId, question, retries }) => ({ cardId, question, retries }))
  }
}
