import type { CheckSet } from './checkSet'
import type { LeechSettings } from './leech'

export type CardStatus = 'queued' | 'generating' | 'ready' | 'needs_attention' | 'failed'
/** A repair assistant fix being processed: 'regenerating' for a regenerate option, 'fixing' otherwise. */
export type FixingKind = 'fixing' | 'regenerating'
/** Why a card is suspended: by the learner, or automatically for a card it keeps failing. */
export type SuspendReason = 'user' | 'leech'
/** The reason a card needs attention again when its fix failed or expired. */
export const FIX_UNFINISHED_REASON = "Fix didn't finish"
export type Verdict = 'correct' | 'wrong' | 'unsure'
export type VerdictSubtype =
  | 'blank'
  | 'marker_instruction'
  | 'no_attempt'
  | 'misconception'
  | 'unsure_checks'
  | 'incomplete'
  | 'off_target'
  | 'none'
  | null
export type Band = 'yes' | 'no' | 'unsure'
export type Author = 'generator' | 'user' | 'appeal_agent'
export type BankSource = 'seeded' | 'user' | 'appeal'
/** 'imported': review history brought in by a deck package import (never has a mark). */
export type RatingSource = 'auto' | 'manual' | 'self_rated_unsure' | 'appeal_override' | 'imported'
/** FSRS grades: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type Grade = 1 | 2 | 3 | 4

export const FIX_TYPES = [
  'learner_wrong',
  'marker_misjudged',
  'paraphrase_rejected',
  'unanticipated_answer',
  'confusing_check',
  'ambiguous_question',
  'answer_key_wrong'
] as const
export type FixType = (typeof FIX_TYPES)[number]
/** Outcomes that change the check set and must pass the regression gate. */
export const CHECK_EDITING_FIX_TYPES: FixType[] = [
  'paraphrase_rejected',
  'unanticipated_answer',
  'confusing_check',
  'ambiguous_question'
]

export interface Thresholds {
  yes: number
  no: number
}

export interface CheckResult {
  p: number
  band: Band
}

export interface Decision {
  verdict: Verdict
  subtype: VerdictSubtype
  reason: string
  bands: Record<string, Band>
  /** For incomplete answers: the instructions of each rule group that did not pass. */
  missing: string[][]
}

/**
 * active: studied as part of "all decks". inactive: visible and selectable, but left out of "all decks".
 * archived: hidden from deck lists by default and never studied; keeps its cards and history.
 */
export type DeckState = 'active' | 'inactive' | 'archived'
export const DECK_STATES: readonly DeckState[] = ['active', 'inactive', 'archived']

export interface Deck {
  id: string
  name: string
  created_at: string
  /** Parent deck id; null for a top-level deck. */
  parent_id: string | null
  /** The deck's own state. */
  state: DeckState
  /** The strictest of the deck's own state and every ancestor's (archived > inactive > active). */
  effective_state: DeckState
  /** Daily new-card limit override; null = the Settings default applies. */
  new_per_day: number | null
  /** Daily review limit override; null = the Settings default applies. */
  reviews_per_day: number | null
  /** Desired retention override (0.70–0.97); null = inherit from the nearest ancestor with one, else the global setting. */
  desired_retention: number | null
  /** Exam date, a local calendar date (YYYY-MM-DD); null = none. Advice only (ExamPlan); subdecks don't inherit it. */
  exam_date: string | null
}

/** Highest daily limit a setting or deck override may hold. */
export const DAILY_LIMIT_MAX = 9999

/** Desired retention bounds for the global setting and deck overrides. */
export const RETENTION_MIN = 0.7
export const RETENTION_MAX = 0.97
/** Bounds of the maximum interval setting, in days. */
export const MAX_INTERVAL_MIN = 1
export const MAX_INTERVAL_MAX = 36500
/** The scheduling settings a fresh install uses (fuzz on). */
export const DEFAULT_FSRS_SETTINGS: Readonly<FsrsSettings> = Object.freeze({ desiredRetention: 0.9, maximumInterval: 36500, enableFuzz: true })

/** Scheduling parameters: the global settings, and what a card is scheduled with once its deck override applies. */
export interface FsrsSettings {
  /** Target probability of recall at the due date, 0.70–0.97. Lower = longer intervals, fewer reviews. */
  desiredRetention: number
  /** Longest interval any rating may give, in days (1–36500). */
  maximumInterval: number
  /** Spread intervals slightly so cards rated together don't all come due on the same day. */
  enableFuzz: boolean
}

/** Daily limits for one deck: new cards and reviews per local day. */
export interface DailyLimits {
  newPerDay: number
  reviewsPerDay: number
}

/** A deck's daily limit overrides; null clears one (the Settings default applies). */
export interface DeckLimitOverrides {
  newPerDay: number | null
  reviewsPerDay: number | null
}

/** Due new and review cards the daily limits keep out of today's queue. */
export interface HeldBack {
  new: number
  review: number
}

export type CardKind = 'free' | 'mcq'

/** A multiple-choice card's options in display order and the index of the correct one. */
export interface McqOptions {
  options: string[]
  correct: number
}

/** One option as submitted by the editor. */
export interface McqOptionInput {
  text: string
  correct: boolean
}

/** A request to fill a multiple-choice draft's empty option slots with the generator agent (mcq:generateOptions). */
export interface McqGenerateRequest {
  question: string
  /** The correct option, if the user wrote one. Missing or blank: the generator writes it, using one slot. */
  answer?: string | null
  /** Wrong options the user already wrote. */
  wrong: string[]
  /** Empty option slots to fill; filled options + slots is at most MCQ_AUTHORING_MAX_OPTIONS. */
  slots: number
}

/** Suggested options for the draft; nothing is saved. */
export interface McqGeneratedOptions {
  /** The user's answer (trimmed) or the generated one. */
  answer: string
  /** Only the newly generated wrong options, trimmed, for the empty slots. */
  wrong: string[]
}

/** Which kinds of draft cards to make from pasted notes. */
export type NotesCardKind = 'free' | 'mcq' | 'mix'

/** A request to draft cards from pasted notes (notes:generateCards). */
export interface NotesGenerateRequest {
  notes: string
  kind: NotesCardKind
}

/** One unsaved draft card made from notes. Multiple-choice drafts have the correct answer plus wrong options. */
export type NoteDraft = { kind: 'free'; question: string; answer: string } | { kind: 'mcq'; question: string; answer: string; wrong: string[] }

/** Draft cards made from notes; nothing is saved. */
export interface NotesGenerated {
  drafts: NoteDraft[]
  /** The generator returned more than NOTES_MAX_DRAFTS drafts and the rest were dropped. */
  capped: boolean
}

export interface Card {
  id: string
  deck_id: string
  question: string
  answer: string
  status: CardStatus
  status_reason: string | null
  manual_marking: boolean
  active_check_set_id: string | null
  created_at: string
  updated_at: string
  kind: CardKind
  /** Set only for kind 'mcq'. */
  mcq: McqOptions | null
  /** Set while a repair assistant fix is processed; the views show it instead of the status. */
  fixing: FixingKind | null
  /** When the fix was applied; it expires FIX_TIMEOUT_MS later. */
  fixing_since: string | null
  /** Why the card is suspended (out of study, exams and counts until unsuspended), or null. */
  suspended: SuspendReason | null
  /** When the card's burial ends (ISO instant); it is not due before then. May be in the past (burial over). */
  buried_until: string | null
  /** Times the card was rated Again in the Review state, by its live schedule (0 without one). See `isLeech`. */
  lapses: number
  /** The card's tags, sorted by `sortTags` (empty when untagged). Rules in src/shared/tags.ts. */
  tags: string[]
  /** "Use reworded questions" (default on); only has an effect while the card has a fresh `CardVariant`. */
  use_variants: boolean
  /** Why reworded questions asked for when the card was written were not made, or null. Cleared when some are made. */
  variant_error: string | null
}

/** Why a card whose answer is only images is self-marked (set by generation; cleared when the answer regains text). */
export const IMAGE_ANSWER_REASON = 'This answer is an image, so you mark it yourself'
/** Why a card turned from self-marked to auto-marked needs attention: it has no checks, and none are made unasked. */
export const NO_CHECKS_REASON = 'No checks yet. Press Regenerate checks to generate them.'
/** As NO_CHECKS_REASON, for checks that never passed the markability test (it is not run unasked either). */
export const UNTESTED_CHECKS_REASON = 'These checks have not passed the markability test. Press Regenerate checks to generate new ones.'

/** Most reworded questions a free-text card can have (question-variants spec). */
export const MAX_CARD_VARIANTS = 2

/** A reworded question of a free-text card, marked with the card's own checks. */
export interface CardVariant {
  id: string
  card_id: string
  text: string
  prompt_version: string
  /** The card question and answer it was written (or last rechecked) for. */
  source_question: string
  source_answer: string
  /** Stale variants are never asked until rechecked or replaced. */
  stale: boolean
  stale_reason: string | null
  created_at: string
}

/** A recheck's outcome: fresh again, or still stale with the reason. */
export type VariantRecheckResult = { status: 'fresh'; variant: CardVariant } | { status: 'stale'; variant: CardVariant; reason: string }

/** One card the Library's panel search matched (see `cards:search`). */
export interface CardSearchHit {
  id: string
  deck_id: string
  kind: CardKind
  question: string
  answer: string
  /** Where the query matched: the question, the answer (for multiple choice, the correct option). */
  in_question: boolean
  in_answer: boolean
  /** Multiple choice only: the first wrong option that matched, or null. */
  option: string | null
  /** The card's lapses, as on `Card`. */
  lapses: number
}

/** Card search results: the first `limit` matches, and how many more matched beyond them. */
export interface CardSearchResults {
  hits: CardSearchHit[]
  more: number
}

export interface CheckSetRow {
  id: string
  card_id: string
  parent_id: string | null
  version: number
  author: Author
  /** Appeal outcome, or `repair:<action>` for edits applied from the repair assistant. */
  fix_type: FixType | `repair:${RepairAction}` | null
  prompt_version: string | null
  json: CheckSet
  markability_passed: boolean | null
  /** Last markability run: each test answer's expected/actual verdict and check results. */
  markability: RegressionResult | null
  saved_anyway: boolean
  created_at: string
}

export const REPAIR_ACTIONS = ['correct_answer', 'rewrite_question', 'edit_checks', 'keep_answer', 'regenerate', 'manual_marking'] as const
export type RepairAction = (typeof REPAIR_ACTIONS)[number]

export interface RepairOption {
  label: string
  explanation: string
  action: RepairAction
  new_answer?: string
  new_question?: string
  check_set?: CheckSet
}

/** The unsaved multiple-choice draft a question rework chat is about (repair:reworkQuestion). */
export interface QuestionReworkContext {
  question: string
  /** The draft's answer row, or null when it is empty. */
  answer: string | null
  /** The draft's filled wrong options. */
  wrong: string[]
  /** Why the generator declined the question. */
  reason: string
}

/** One question rework turn: the whole transcript (hidden `[system]` turns included) and the rewordings offered. */
export interface QuestionReworkTurn {
  transcript: ChatMessage[]
  /** Only `rewrite_question` options, each with `new_question`; null when the reply offered none. */
  options: RepairOption[] | null
}

export interface RepairSession {
  id: string
  card_id: string
  check_set_id: string | null
  transcript: ChatMessage[]
  options: RepairOption[] | null
  applied_action: RepairAction | null
  created_at: string
  closed_at: string | null
}

export interface BankEntry {
  id: string
  card_id: string
  answer: string
  expected_verdict: 'correct' | 'wrong'
  source: BankSource
  created_at: string
}

export interface MarkerProfile {
  id: string
  marker: MarkerKind
  model_version: string
  t_yes: number
  t_no: number
  calibrated_at: string
  report: CalibrationReport
}

export interface MarkRow {
  id: string
  card_id: string
  /** Null for multiple-choice marks, which are not marked by checks. */
  check_set_id: string | null
  marker_profile_id: string | null
  learner_answer: string
  results: Record<string, CheckResult>
  verdict: Verdict
  subtype: VerdictSubtype
  reason: string
  overridden: boolean
  suspect: boolean
  created_at: string
  /** Question shown → result shown, in ms; null when not timed. */
  answer_ms: number | null
  /** The question the answer was given to (a reworded question or the card's question); null for older marks. */
  question_shown: string | null
}

/**
 * The question an appealed answer was given to, when it differs from the card's question. `reworded`: it is one of
 * the card's current reworded questions. `unknown`: it matches none of them, so it was either a reworded question
 * since deleted or an earlier wording of the card's question (marks don't record which).
 */
export interface ShownQuestion {
  text: string
  kind: 'reworded' | 'unknown'
}

/** What an appeal disputes, from a study mark or an exam answer (exam answers have no subtype). */
export type DisputedAnswer = Pick<MarkRow, 'learner_answer' | 'verdict' | 'subtype' | 'reason' | 'results'> & {
  /** Where the answer was given. */
  source: 'study' | 'exam'
}

export interface ReviewLogRow {
  id: string
  card_id: string
  mark_id: string | null
  rating: Grade
  source: RatingSource
  state_before: unknown
  state_after: unknown
  reviewed_at: string
  superseded_by: string | null
  /** Answer duration in ms, copied from the answer it rates; null when not timed. */
  answer_ms: number | null
  /** When the learner undid this rating; null when not undone. Undone entries count for nothing. */
  undone_at: string | null
}

export interface AppealProposal {
  fix_type: FixType
  final_verdict: 'correct' | 'wrong'
  explanation: string
  /** Full replacement check set, for outcomes that edit checks. */
  check_set?: CheckSet
  /** New question text, for ambiguous_question. */
  new_question?: string
  /** New answer text, for answer_key_wrong. */
  new_answer?: string
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AppealRow {
  id: string
  /** The disputed study mark; null for an appeal on an exam answer. */
  mark_id: string | null
  /** The disputed exam answer (exam and 0-based question position); null for an appeal on a mark. */
  exam_id: string | null
  exam_position: number | null
  transcript: ChatMessage[]
  proposal: AppealProposal | null
  fix_type: FixType | null
  final_verdict: 'correct' | 'wrong' | null
  old_check_set_id: string | null
  new_check_set_id: string | null
  created_at: string
  closed_at: string | null
}

// ---------- configuration ----------

export type MarkerKind = 'jev' | 'laya'
export type ProviderKind = 'openai_compat' | 'anthropic'
export type AgentName = 'generator' | 'appeal'

export interface AgentConfig {
  provider: ProviderKind
  baseUrl: string
  model: string
  /** Masked when sent to the renderer; never the real key. */
  apiKeyMasked?: string
}

export interface MarkerConfig {
  kind: MarkerKind
  /** Jev pinned model version, e.g. jev-1.14.0 */
  jevModel: string
  /** Laya base URL, e.g. http://localhost:8000 */
  layaUrl: string
  /** Laya checkpoint pinned on every request: english | multilingual | typed-decisions */
  layaModel: string
  apiKeyMasked?: string
}

export interface AppConfig {
  marker: MarkerConfig
  agents: Record<AgentName, AgentConfig>
  shareAgentConfig: boolean
  generationConcurrency: number
  /** Rows (the answer included) a new multiple-choice draft starts with, 2–4. */
  mcqDefaultOptions: number
  setupComplete: boolean
  /** Default daily limits for every deck without its own override, 0–9999 each. */
  limits: DailyLimits
  /** Automatic database backups. Always filled in by the main process; optional so older payloads stay valid. */
  backups?: BackupSettings
  /** Global scheduling settings. Always filled in by the main process; optional so older payloads stay valid. */
  fsrs?: FsrsSettings
  /** Leech detection. Always filled in by the main process; optional so older payloads stay valid. */
  leech?: LeechSettings
}

/**
 * What a rating did to the card's leech status; flags are present only when true. `becameLeech`: the rating took the
 * card's lapses to the leech threshold. `leechSuspended`: the card was suspended automatically as a result.
 */
export interface LeechOutcome {
  becameLeech?: boolean
  leechSuspended?: boolean
}

// ---------- data backup ----------

/** Why a backup was taken. daily and quit are the automatic kinds. */
export type BackupKind = 'daily' | 'quit' | 'manual' | 'pre-migration' | 'pre-restore'

export interface BackupSettings {
  /** How many local days of automatic backups to keep, 1–60. */
  keepDays: number
}

/** One file in the backups folder. */
export interface BackupInfo {
  /** File name inside the backups folder, e.g. study-20261127-081500-daily.db. */
  name: string
  kind: BackupKind
  /** ISO timestamp of when the backup was taken. */
  created_at: string
  bytes: number
}

/** The most recent backup or cleanup failure since the app started. */
export interface BackupFailure {
  /** ISO timestamp. */
  at: string
  message: string
}

/** What the Settings Backups section shows. */
export interface BackupOverview {
  /** Newest first. */
  backups: BackupInfo[]
  lastFailure: BackupFailure | null
  /** Set after a restore that could not find some images, until dismissed (data-backup spec). */
  restoreNotice?: RestoreNotice | null
}

/** What the last restore could not bring back, shown in Settings › Backups after the restart. */
export interface RestoreNotice {
  /** ISO timestamp of the restore. */
  at: string
  /** Images the restored file lists that were in neither the media folder nor the backups' image store. */
  missingImages: number
}

/** A database file picked for Restore from file…, remembered by the main process until it is restored. */
export interface PickedBackupFile {
  /** The file's name, without its folder. */
  name: string
  /** ISO timestamp of the file's last change. */
  modified_at: string
  bytes: number
}

// ---------- regression / calibration ----------

export interface BankRunEntry {
  entry: { id?: string; answer: string; expected: 'correct' | 'wrong'; source?: BankSource | 'fixture' }
  decision: Decision
  results: Record<string, CheckResult>
  /** Verdict under the currently active version, when comparing. */
  previous?: Verdict
  agrees: boolean
}

export interface RegressionResult {
  passed: boolean
  entries: BankRunEntry[]
}

export interface CalibrationReport {
  /**
   * static = Jev's fixed per-model thresholds, no fixtures run; search = thresholds fitted to
   * fixtures (Laya). check = a Jev health check saved by older versions; kept so those rows load.
   */
  mode: 'static' | 'check' | 'search'
  t_yes: number
  t_no: number
  agreement: number
  unsure_rate: number
  total: number
  disagreements: { fixture: string; answer: string; expected: string; got: string }[]
  /** Fixtures with a check between 0.3 and 0.7, where run-to-run noise can flip the verdict. */
  borderline: { fixture: string; answer: string; checks: { id: string; p: number }[] }[]
  /** Agreement per expected verdict, e.g. how many correct answers were marked correct. */
  by_verdict: Partial<Record<'correct' | 'wrong' | 'unsure', { agreement: number; total: number }>>
  /** Mean of the per-verdict agreements; what threshold search maximizes. */
  balanced_agreement: number
  user_agreement?: number
  user_total?: number
  low_agreement: boolean
}

export interface ConnectionTestResult {
  target: 'marker' | AgentName
  ok: boolean
  message: string
}

export interface StudyItem {
  card: Card
  due_at: string
  /** Multiple-choice cards only: the option texts in this session's shuffled display order. */
  choices?: string[]
  /** The reworded question asked this time; absent when the card's own question is asked. A retry keeps it. */
  variant?: { id: string; text: string }
}

/** Time per card for estimates; `estimated` means too few timed answers, so a fixed fallback is used. */
export interface PerCardTime {
  ms: number
  estimated: boolean
}

export interface RetentionStats {
  /** Counted reviews of review-state cards in the window. */
  reviews: number
  /** Share rated Hard, Good or Easy; null below the minimum review count. */
  share: number | null
  /** Share of those reviews that were auto-marked; null when there are none. */
  autoShare: number | null
  daily: { date: string; reviews: number; recalled: number }[]
}

export interface MaturityStats {
  mature: number
  daily: { date: string; mature: number }[]
}

export interface StudyStats {
  due: number
  /** Cards in today's limited queue: due cards the daily limits admit (learning cards included). */
  toStudy: number
  /** Due cards the daily limits hold back today. */
  heldBack: HeldBack
  perCard: PerCardTime
  retention: RetentionStats
  maturity: MaturityStats
}

/** Study history for the Study screen's deck view: what was reviewed, how consistently, and per-deck recall. */
export interface StudyHistory {
  /** Local date of today, YYYY-MM-DD. */
  today: string
  /** Counted reviews per local date, oldest first: from the Monday 25 weeks before this week's, through today. */
  days: { date: string; count: number }[]
  /** Days in a row with at least one counted review; `current` ends today, or yesterday if today has none yet. */
  streak: { current: number; longest: number }
  /** Decks with counted reviews in the last 30 days, most reviews first. `share` is null below the minimum. */
  decks: { deckId: string; reviews: number; recalled: number; share: number | null }[]
}

/**
 * Rough steady-state reviews a day for a deck selection at some desired retentions: one review per card in the Review
 * state every interval-at-that-retention days, plus the new cards a day the daily limits would admit.
 */
export interface WorkloadEstimate {
  /** Ready, unsuspended cards in the Review state the estimate is based on; 0 means not enough history yet. */
  reviewCards: number
  /** New cards a day at the daily new-card limits (included in every point). */
  newPerDay: number
  /** One per requested retention, in the order asked. `reviewsPerDay` includes `newPerDay`; not rounded. */
  points: { retention: number; reviewsPerDay: number }[]
}

/** Exam planner buffer: whole days before the exam by which every card should have been started. */
export const EXAM_BUFFER_DEFAULT = 2
export const EXAM_BUFFER_MAX = 30

/**
 * Advice for a deck's exam date (exam-planner spec): the deck and the subdecks its study session covers, ready and
 * unsuspended cards only. Days are the user's local days, as the daily limits count them. Changes no schedule.
 */
export interface ExamPlan {
  /** The exam date and today, local YYYY-MM-DD. */
  examDate: string
  today: string
  /** upcoming: the exam is after today; today: it is today; passed: it was before today. */
  status: 'upcoming' | 'today' | 'passed'
  /** Local days from today to the exam date: 0 today, negative once passed. */
  daysLeft: number
  bufferDays: number
  /** Cards the plan covers, and those of them never studied (new). */
  cards: number
  unstarted: number
  /** Days new cards can be started on, today included (at least 1 when upcoming; 0 otherwise). */
  startDays: number
  /** Upcoming, but no further away than the buffer: everything has to start today. */
  insideBuffer: boolean
  /** New cards started today in the deck and its subdecks; they count against today's share. */
  newStartedToday: number
  /** New cards a day needed to start every unstarted card in the start days (at most DAILY_LIMIT_MAX); null unless upcoming. */
  neededNewPerDay: number | null
  /** The daily new-card limit to apply; null when the exam isn't upcoming or nothing is left to start. */
  suggestedNewPerDay: number | null
  /** The deck's current daily new-card limit (its override, else the Settings default). */
  currentNewPerDay: number
  /** Whether the current limit is at least the needed figure; null unless upcoming. */
  meetsCurrentLimit: boolean | null
  /** Mean projected showings a day from today to the day before the exam, new ones included; null unless upcoming. Not rounded.
   *  Optimistic: every showing is rated Good, so real reviews are likely higher. */
  expectedReviewsPerDay: number | null
  /** Mean predicted recall (0–1) of the cards at the start of the exam day; never-started cards count 0. Null with no cards.
   *  Optimistic: no card is assumed forgotten, so real recall is likely lower. */
  predictedRecall: number | null
}

export interface ForecastDay {
  date: string
  count: number
  byDeck: Record<string, number>
}

export interface Forecast {
  /** Local date of today, YYYY-MM-DD. */
  today: string
  month: string
  days: ForecastDay[]
  /** For each day of the month: ready cards due on or before the end of that day. */
  aheadCounts: Record<string, number>
  /**
   * The first local date with ready cards due after the month (after today when `month` is the
   * current month), from the same decks as the rest of the forecast; null if there is none.
   */
  nextDue: string | null
  perCard: PerCardTime
  /** Cards due now that today's daily limits hold back, for the same decks. */
  todayHeldBack: HeldBack
}

// ---------- import / export ----------

/** 0-based column indexes into each row's fields. */
export interface ImportMapping {
  question: number
  answer: number
  deck: number | null
  /** Multiple-choice options, one per line. Omitted or null: no options column. */
  options?: number | null
  /** Tags, separated by whitespace. Omitted or null: no tags column. */
  tags?: number | null
}

export interface ImportOptions {
  /** Omitted: guessed from Anki headers or header names. */
  mapping?: ImportMapping
  /** Omitted: guessed. */
  hasHeader?: boolean
  /** Deck for rows with no deck value. */
  fallbackDeckId?: string | null
}

export type ImportMode = 'manual' | 'generate'

/** Options for creating a free-text card (`cards:create`); every flag is optional, so older callers omit them. */
export interface CreateCardOptions {
  /** Save the card ready and self-marked (manual marking on, scheduled), with no check generation. */
  manual?: boolean
  /**
   * Also write MAX_CARD_VARIANTS reworded questions: in the card's generation job after its checks, or (with `manual`)
   * by one background generator call on its own.
   */
  variants?: boolean
}

export interface ImportColumn {
  index: number
  /** Header row value or Anki `#columns` name, if any. */
  name: string | null
  /** First data value, to help the user tell columns apart. */
  example: string
  /** Notetype, tags or GUID column of an Anki export. */
  metadata: boolean
}

export interface ImportCard {
  line: number
  question: string
  answer: string
  deckName: string
  /** Set for a multiple-choice row: its options in order (the answer is the correct one). */
  options?: string[]
  /** The row's valid tags (rules in src/shared/tags.ts); empty without a tags column. Sorted in the preview sample. */
  tags: string[]
}

export interface ImportPlan {
  columns: ImportColumn[]
  mapping: ImportMapping
  hasHeader: boolean
  /** The file had Anki header lines. */
  anki: boolean
  /** Every card the import will create. */
  toImport: number
  /** Rows not imported, by reason. Cloze rows are not supported and are never imported. */
  skipped: { invalid: number; duplicate: number; cloze: number }
  /**
   * Cards of imported rows that are not imported: `reverse`, the back-to-front card of each imported row whose note
   * type makes a reversed card (the row itself is imported front to back). Reverse cards are not supported.
   */
  skippedCards: { reverse: number }
  /** Line numbers of invalid rows (first 20). */
  invalidLines: number[]
  newDecks: string[]
  mediaRemoved: number
  /** Cards to import whose answer is two words or fewer. */
  shortAnswers: number
  sample: ImportCard[]
  /** Some rows have no deck value and no fallback deck is chosen. */
  needsFallback: boolean
  /** Over the cards to import: distinct tags (case-insensitive) and tags dropped for breaking the tag rules. */
  tags: { distinct: number; dropped: number }
}

export interface ImportResult {
  imported: number
  deckIds: string[]
}

// ---------- deck package (.apkg) import ----------

/** Which fields of a package note type fill a card's question and answer (0-based indexes into its field names). */
export interface PackageFieldMapping {
  question: number
  answer: number
}

export interface PackageImportOptions {
  /** By note type id (as a string); a note type left out uses its default mapping. */
  mappings?: Record<string, PackageFieldMapping>
  /** Deck for notes whose package deck is missing. */
  fallbackDeckId?: string | null
}

/**
 * Why package notes or cards are not imported. Notes: `cloze` (cloze notes aren't supported), `reverseOnly` (only a
 * reverse card), `invalid`, `duplicate`, `missingNoteType`, `noCards`. Cards of imported notes: `reverse` (reverse
 * cards aren't supported) and `extraTemplates` (a third or later card template).
 */
export type PackageSkipReason = 'cloze' | 'reverseOnly' | 'invalid' | 'duplicate' | 'missingNoteType' | 'noCards' | 'reverse' | 'extraTemplates'

/** One skip reason with a count, and the sentence the preview shows for it. */
export interface PackageSkipCount {
  reason: PackageSkipReason
  /** Notes for note reasons, cards for card reasons. */
  count: number
  unit: 'notes' | 'cards'
  message: string
}

/** A planned card (each imported note makes one free card) as the preview shows it. */
export interface PackageSampleNote {
  noteTypeName: string
  question: string
  answer: string
  deckName: string
  /** Sorted. */
  tags: string[]
  suspended: boolean
}

/** One package note type in the preview: its fields, the mapping in use and what its notes become. */
export interface PackageNoteTypeSummary {
  id: number
  name: string
  cloze: boolean
  fieldNames: string[]
  mapping: PackageFieldMapping
  /** The package's notes of this type, and how many of them are imported (one card each). */
  notes: number
  plannedNotes: number
  /** Non-zero skip counts for this note type's notes and cards. */
  skipped: PackageSkipCount[]
  /** The first planned card, if any. */
  sample: PackageSampleNote | null
}

export interface PackageImportPlan {
  noteTypes: PackageNoteTypeSummary[]
  /** Every card the import will create: one free card per imported note. */
  toImport: number
  /** Planned cards that stay suspended. */
  suspended: number
  /** Planned cards that have review log entries, and the entries they carry. */
  history: { cards: number; reviews: number }
  /** Notes skipped, by reason. */
  skipped: { cloze: number; reverseOnly: number; invalid: number; duplicate: number; missingNoteType: number; noCards: number }
  /** Package cards of imported notes that are not imported, by reason. */
  skippedCards: { reverse: number; extraTemplates: number }
  /** Every non-zero skip count with its message, notes first. */
  skipReasons: PackageSkipCount[]
  newDecks: string[]
  /** Some notes' decks are missing from the package and no fallback deck is chosen. */
  needsFallback: boolean
  /** Over the planned notes: distinct tags (case-insensitive) and tags dropped for breaking the tag rules. */
  tags: { distinct: number; dropped: number }
  /**
   * Images planned for storing (distinct), references left out by reason, sounds dropped, and planned notes some of
   * whose formatting was dropped because it would not read back.
   */
  media: { images: number; tooLarge: number; unsupported: number; damaged: number; missing: number; sounds: number; formattingDropped: number }
  sample: PackageSampleNote[]
}

/** How a package import is committed. */
export interface PackageImportCommitOptions {
  /** Bring review history: replayed through the scheduler and kept. Off: the cards start new. */
  history: boolean
  /** As the text import: 'manual' saves cards ready and manually marked, 'generate' queues them for checks. */
  mode: ImportMode
  /** Only a `packageImport:cancel` given this token stops the commit (a panel's own request). */
  cancelToken?: string
}

export interface PackageImportResult {
  /** Cards created. */
  imported: number
  deckIds: string[]
  /** Planned cards skipped because their question was stored in their deck by the time of the commit. */
  duplicates: number
  /** Imported cards left suspended. */
  suspended: number
  /** Imported review-log entries written, and replayed entries left out by the per-import cap (the oldest). */
  reviews: number
  reviewsDropped: number
  /** Images stored. */
  images: number
}

/** An opened package import: the file's name (never its path) and the preview with default options. */
export interface PackageImportOpened {
  fileName: string
  plan: PackageImportPlan
}

// ---------- exams ----------

/** A deck as selected for an exam; `name` is its path when the exam started. */
export interface ExamDeck {
  id: string
  name: string
}

export interface ExamSummary {
  id: string
  /** The decks the user selected; empty means every active deck. */
  decks: ExamDeck[]
  /** Number of questions. */
  size: number
  time_limit_ms: number | null
  started_at: string
  /** started_at + time_limit_ms; null without a time limit. */
  deadline: string | null
  finished_at: string | null
  /** Correct answers; null until finished. */
  score: number | null
  answered: number
  /** Saved answers not marked yet: answers are marked when the exam is submitted (0 while running is normal). */
  unmarked: number
  /** True when an appeal changed any answer's verdict (so the score is adjusted). */
  adjusted: boolean
}

/** A question as shown during an exam: never carries the verdict or answer key. */
export interface ExamQuestion {
  /** 0-based. */
  position: number
  card_id: string
  kind: CardKind
  question: string
  /** Multiple choice only: the options in this exam's display order. */
  choices: string[] | null
  answered: boolean
  /** The learner's saved answer (option text for multiple choice); null when unanswered. Editable until submit. */
  answer: string | null
  /** "Come back to this". */
  flagged: boolean
}

export interface ExamResult extends ExamQuestion {
  /** Null when not answered. */
  learner_answer: string | null
  answer_key: string
  /** Null for a saved answer that couldn't be marked yet (see `mark_error`). */
  verdict: Verdict | null
  reason: string
  answer_ms: number | null
  /** Why marking this answer last failed, while it is unmarked. */
  mark_error: string | null
  /** True while this answer is being marked (after submit or a retry). */
  marking: boolean
  /** The verdict before an appeal changed it; null when no appeal changed it. */
  adjusted_from: Verdict | null
  /** True when the answer can be disputed: a marked free-text answer whose card and check set still exist. */
  disputable: boolean
}

/** One answer of a submitted exam marked, or failed to mark; sent to every listener. */
export interface ExamMarkProgress {
  exam_id: string
  position: number
  /** Null when marking failed (see `error`). */
  verdict: Verdict | null
  error: string | null
  /** How many of this exam's answers are still being marked. */
  pending: number
}

export interface ExamDetail extends ExamSummary {
  questions: ExamQuestion[]
  /** Null while the exam is running, so verdicts stay hidden until the end. */
  results: ExamResult[] | null
}

export type ExamAnswerReply =
  | { kind: 'recorded'; answered: number; size: number }
  /** The answer arrived after the deadline: it was rejected and the exam is finished. */
  | { kind: 'time_up'; exam: ExamDetail }
