import { z } from 'zod'
import { LEECH_THRESHOLD_MAX, LEECH_THRESHOLD_MIN } from './leech'
import { MEDIA_MAX_BYTES, MEDIA_TOO_LARGE } from './media'
import { MCQ_OPTION_MAX_CHARS } from './mcq'
import { NOTES_MAX_CHARS } from './notes'
import { isCalendarDate } from './dates'
import { DAILY_LIMIT_MAX, EXAM_BUFFER_MAX, MAX_CARD_VARIANTS, MAX_INTERVAL_MAX, MAX_INTERVAL_MIN, RETENTION_MAX, RETENTION_MIN } from './types'

const id = z.string().min(1)
const grade = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
const verdict = z.enum(['correct', 'wrong'])
/** A duration in whole milliseconds. */
const ms = z.number().int().nonnegative()
/** Minutes from local time to UTC, as Date.getTimezoneOffset() returns. */
const tz = z.number().int().min(-14 * 60).max(14 * 60)

/** A local calendar date, YYYY-MM-DD, that exists (2026-02-30 doesn't). */
const examDate = z.string().refine(isCalendarDate, 'Expected a calendar date (YYYY-MM-DD)')
/** Exam planner buffer: whole days before the exam by which every card should be started. */
const examBuffer = z.number().int().min(0).max(EXAM_BUFFER_MAX)

/** File text sent for import; 5 MB of UTF-8 is at most this many UTF-16 units. Main checks the byte size. */
const importText = z.string().max(5 * 1024 * 1024)
const column = z.number().int().min(0).max(1000)
const importOptions = z.object({
  mapping: z.object({ question: column, answer: column, deck: column.nullable(), options: column.nullable().optional(), tags: column.nullable().optional() }).optional(),
  hasHeader: z.boolean().optional(),
  fallbackDeckId: id.nullable().optional()
})

/** A package import commit's cancel token (the panel makes one per commit). */
const cancelToken = z.string().min(1).max(100)

/** Card ids for a bulk card change; unknown ids refuse the whole request. */
const cardIds = z.array(id).min(1).max(50_000)

/** A deck package import's options: field mappings by note type id, and the deck for notes without one. */
const packageColumn = z.number().int().min(0).max(1000)
const packageImportOptions = z.object({
  mappings: z
    .record(z.string().max(30), z.object({ question: packageColumn, answer: packageColumn }))
    .refine((m) => Object.keys(m).length <= 10_000, 'Too many note types')
    .optional(),
  fallbackDeckId: id.nullable().optional()
})
/** Tags as sent; only sizes are bounded here, the tag rules (src/shared/tags.ts) are checked in main so errors are readable. */
const tagList = z.array(z.string().max(1000)).max(1000)

/** `cards:create` options (see CreateCardOptions); unknown keys are dropped. */
const createCardOptions = z.object({ manual: z.boolean().optional(), variants: z.boolean().optional() })

const mcqOptions = z.array(z.object({ text: z.string().max(MCQ_OPTION_MAX_CHARS), correct: z.boolean() })).max(50)

const optionText = z.string().max(MCQ_OPTION_MAX_CHARS)
/** Option generation for the editor; the 4-option total and blank/repeat rules are checked in main so errors are readable. */
const mcqGenerateRequest = z.object({
  question: optionText,
  answer: optionText.nullable().optional(),
  wrong: z.array(optionText).max(4),
  slots: z.number().int().min(1).max(4)
})

/** The unsaved draft and the generator's reason, for the question rework chat. */
const questionReworkContext = z.object({
  question: optionText.refine((q) => q.trim().length > 0, 'question is blank'),
  answer: optionText.nullable(),
  wrong: z.array(optionText).max(4),
  reason: z.string().min(1).max(4000)
})
/** Pasted notes and the kinds of draft cards to make from them. */
const notesGenerateRequest = z.object({
  notes: z.string().max(NOTES_MAX_CHARS * 5),
  kind: z.enum(['free', 'mcq', 'mix'])
})
/** Most messages a renderer-held chat transcript may carry over IPC. */
export const CHAT_TRANSCRIPT_MAX = 40
/** Whether one more message still fits in a renderer-held chat transcript. */
export function chatHasRoom(transcript: readonly unknown[]): boolean {
  return transcript.length + 1 <= CHAT_TRANSCRIPT_MAX
}
/** The chat so far, held by the renderer (the main process stores nothing). */
const chatTranscript = z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(20000) })).max(CHAT_TRANSCRIPT_MAX)

const agentConfig = z.object({
  provider: z.enum(['openai_compat', 'anthropic']),
  baseUrl: z.string(),
  model: z.string(),
  apiKeyMasked: z.string().optional()
})

/** A local date (YYYY-MM-DD) to study ahead to. */
const aheadDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
/** A daily new-card or review limit. */
const dailyLimit = z.number().int().min(0).max(DAILY_LIMIT_MAX)
/** A desired retention, global or a deck override. */
const retention = z.number().min(RETENTION_MIN).max(RETENTION_MAX)

export const AppConfigSchema = z.object({
  marker: z.object({
    kind: z.enum(['jev', 'laya']),
    jevModel: z.string().min(1),
    layaUrl: z.string().min(1),
    layaModel: z.string().min(1).default('english'),
    apiKeyMasked: z.string().optional()
  }),
  agents: z.object({ generator: agentConfig, appeal: agentConfig }),
  shareAgentConfig: z.boolean(),
  generationConcurrency: z.number().int().min(1).max(8),
  // Rows (answer included) a new multiple-choice draft starts with.
  mcqDefaultOptions: z.number().int().min(2).max(4).default(2),
  setupComplete: z.boolean(),
  // Default daily limits for decks without their own override. Optional so older payloads stay valid; the main
  // process keeps the stored value when it's missing.
  limits: z.object({ newPerDay: dailyLimit, reviewsPerDay: dailyLimit }).optional(),
  // Optional so older payloads stay valid; the main process keeps the stored value when it's missing.
  backups: z.object({ keepDays: z.number().int().min(1).max(60) }).optional(),
  // Scheduling settings. Optional so older payloads stay valid; the main process keeps the stored value when it's missing.
  fsrs: z
    .object({ desiredRetention: retention, maximumInterval: z.number().int().min(MAX_INTERVAL_MIN).max(MAX_INTERVAL_MAX), enableFuzz: z.boolean() })
    .optional(),
  // Leech detection. Optional so older payloads stay valid; the main process keeps the stored value when it's missing.
  leech: z.object({ threshold: z.number().int().min(LEECH_THRESHOLD_MIN).max(LEECH_THRESHOLD_MAX), autoSuspend: z.boolean() }).optional()
})

/**
 * Every IPC channel and the zod schema for its argument tuple.
 * The main process validates each payload before calling a handler.
 */
export const CHANNELS = {
  'config:get': z.tuple([]),
  'config:save': z.tuple([AppConfigSchema]),
  'config:setKey': z.tuple([z.enum(['marker', 'generator', 'appeal']), z.string()]),
  'config:test': z.tuple([]),

  // The renderer's theme choice, mirrored so main can give the next window a matching native background.
  'appearance:setTheme': z.tuple([z.enum(['light', 'dark', 'system'])]),

  'marker:status': z.tuple([]),
  'calibration:run': z.tuple([z.boolean()]),
  'calibration:accept': z.tuple([z.string(), z.any()]),
  'calibration:profiles': z.tuple([]),

  // Effectively archived decks are left out unless includeArchived is set.
  'decks:list': z.union([z.tuple([]), z.tuple([z.object({ includeArchived: z.boolean().optional() })])]),
  'decks:setState': z.tuple([id, z.enum(['active', 'inactive', 'archived'])]),
  // Parent deck id; null or undefined creates a top-level deck.
  'decks:create': z.tuple([z.string().min(1), id.nullable().optional()]),
  // Target parent id, or null to move to the top level.
  'decks:move': z.tuple([id, id.nullable()]),
  'decks:rename': z.tuple([id, z.string().min(1)]),
  // Move target is optional when the deck has no cards of its own (only its subdecks move up).
  'decks:delete': z.tuple([
    id,
    z.discriminatedUnion('mode', [z.object({ mode: z.literal('move'), to: id.optional() }), z.object({ mode: z.literal('delete_cards') })]).optional()
  ]),
  'decks:stats': z.tuple([]),
  // Deck id, then its daily limit overrides; null clears one (the Settings default applies). Returns the deck.
  'decks:setLimits': z.tuple([id, z.object({ newPerDay: dailyLimit.nullable(), reviewsPerDay: dailyLimit.nullable() })]),
  // Deck id, then its desired retention override (0.70–0.97); null clears it (inherit). Returns the deck.
  'decks:setRetention': z.tuple([id, retention.nullable()]),
  // Deck id; the retention it gets without its own override: { value, from } (from = the ancestor deck that sets it,
  // null = the global setting).
  'decks:inheritedRetention': z.tuple([id]),
  // Deck id, then its exam date (a local calendar date, YYYY-MM-DD), or null to clear it. Returns the deck.
  'decks:setExamDate': z.tuple([id, examDate.nullable()]),

  // Exam planner (advice only; see ExamPlan). Deck id, tz, then the buffer in whole days (0–30, default 2).
  // plan → ExamPlan, or null when the deck has no exam date. apply → the deck, its new-card limit set to the plan's
  // suggestion (refused when there is none).
  'planner:plan': z.union([z.tuple([id, tz]), z.tuple([id, tz, examBuffer])]),
  'planner:apply': z.union([z.tuple([id, tz]), z.tuple([id, tz, examBuffer])]),

  // Deck id (none = every deck), then options; effectively archived decks' cards are left out unless includeArchived.
  'cards:list': z.union([z.tuple([]), z.tuple([id.optional()]), z.tuple([id.optional(), z.object({ includeArchived: z.boolean().optional() })])]),
  'cards:get': z.tuple([id]),
  // Deck id, question, answer, optional tags (rules checked in main, saved with the card), then optional
  // CreateCardOptions ({ manual } saves it self-marked, with no generation; { variants } also writes reworded questions).
  'cards:create': z.union([
    z.tuple([id, z.string().min(1), z.string().min(1)]),
    z.tuple([id, z.string().min(1), z.string().min(1), tagList]),
    z.tuple([id, z.string().min(1), z.string().min(1), tagList, createCardOptions])
  ]),
  // Option rules (count, blanks, duplicates, one correct) are checked in main so errors are readable.
  'cards:createMcq': z.union([z.tuple([id, z.string(), mcqOptions]), z.tuple([id, z.string(), mcqOptions, tagList])]),
  'cards:editMcq': z.tuple([id, z.string(), mcqOptions]),

  // Reworded questions of a free-text card (question-variants spec). list → CardVariant[]; generate (card, how many,
  // default 2) → the card's CardVariant[] (refused with a readable message for multiple choice, a full card, or one
  // whose reworded questions are already being made);
  // recheck (variant) → VariantRecheckResult; setUse (card, on) → Card.
  'variants:list': z.tuple([id]),
  // Whether the card's reworded questions are being made (a generate is refused meanwhile); a change event is sent
  // when one starts and ends.
  'variants:inProgress': z.tuple([id]),
  'variants:generate': z.union([z.tuple([id]), z.tuple([id, z.number().int().min(1).max(MAX_CARD_VARIANTS)])]),
  'variants:recheck': z.tuple([id]),
  'variants:delete': z.tuple([id]),
  'variants:setUse': z.tuple([id, z.boolean()]),
  // Suggests the answer (if missing) and wrong options for a draft; returns McqGeneratedOptions, saves nothing.
  'mcq:generateOptions': z.tuple([mcqGenerateRequest]),
  'cards:regenerate': z.tuple([id]),
  'cards:editText': z.tuple([id, z.string().min(1), z.string().min(1), z.boolean()]),
  'cards:setManual': z.tuple([id, z.boolean()]),
  'cards:delete': z.tuple([id]),
  // Card ids, then the target deck id.
  'cards:move': z.tuple([z.array(id).min(1).max(50_000), id]),
  // Card ids, then true to suspend (as the learner's choice) or false to unsuspend. Unknown ids refuse the whole request.
  'cards:suspend': z.tuple([z.array(id).min(1).max(50_000), z.boolean()]),
  // Card ids, then tz (the renderer's getTimezoneOffset()): buried until the start of the next local day.
  'cards:bury': z.tuple([z.array(id).min(1).max(50_000), tz]),
  'cards:unbury': z.tuple([z.array(id).min(1).max(50_000)]),
  // Source card id, then the deck the copy goes into.
  'cards:duplicate': z.tuple([id, id]),
  'cards:since': z.tuple([z.string()]),
  'cards:importPreview': z.tuple([importText, importOptions]),
  'cards:import': z.tuple([importText, importOptions, z.enum(['manual', 'generate'])]),
  'cards:export': z.tuple([z.array(id).max(50_000)]),
  // The Library panel's card text search: query, then options; returns CardSearchResults (capped, with a count of the rest).
  'cards:search': z.union([z.tuple([z.string().max(1000)]), z.tuple([z.string().max(1000), z.object({ includeArchived: z.boolean().optional() })])]),
  // Card ids, then tags: replace each card's tags / add to them / remove from them (case-insensitively). All or nothing.
  // Add and remove return how many cards changed.
  'cards:setTags': z.tuple([cardIds, tagList]),
  'cards:addTags': z.tuple([cardIds, tagList]),
  'cards:removeTags': z.tuple([cardIds, tagList]),
  // Every tag in use across all decks with its card count: TagCount[], sorted.
  'tags:list': z.tuple([]),

  'checks:versions': z.tuple([id]),
  'checks:bank': z.tuple([id]),
  'checks:addBank': z.tuple([id, z.string().min(1), verdict]),
  'checks:deleteBank': z.tuple([id]),
  'checks:save': z.tuple([id, z.unknown(), z.boolean()]),
  'checks:run': z.tuple([id, z.unknown(), z.string()]),
  'checks:validate': z.tuple([z.unknown()]),

  // Deck ids: empty means every effectively active deck (also for the study:stats/forecast/dueNext/history channels).
  // With a local date: study ahead to the end of that day.
  // Then tz, then options: ignoreLimits queues every due card regardless of the daily limits.
  'study:due': z.union([
    z.tuple([z.array(id), aheadDate.optional(), tz.optional()]),
    z.tuple([z.array(id), aheadDate.optional(), tz.optional(), z.object({ ignoreLimits: z.boolean().optional() })])
  ]),
  // thinkMs: question shown → submit, measured in the renderer. Then the id of the reworded question the queue item
  // asked (its `variant`), or null / absent for the card's own question.
  'study:submit': z
    .tuple([id, z.string(), ms])
    .rest(id.nullable())
    .refine((a) => a.length <= 4, 'Too many arguments'),
  'study:easy': z.tuple([id]),
  'study:manualRate': z.tuple([id, grade, ms]),
  'study:selfRate': z.tuple([id, id.nullable(), grade, ms]),
  // Review-log entry id: undoes the card's latest rating; returns the restored { due_at }.
  'study:undo': z.tuple([id]),
  // tz: the renderer's Date.getTimezoneOffset(), so dates are the user's local dates.
  'study:stats': z.tuple([z.array(id), tz]),
  // after: the selected day in the viewed month (YYYY-MM-DD) that "Next due" steps forward from, or null.
  'study:forecast': z.tuple([z.array(id), z.string().regex(/^\d{4}-\d{2}$/), tz, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()]),
  'study:dueNext': z.tuple([z.array(id), tz]),
  'study:history': z.tuple([z.array(id), tz]),
  // Deck ids, then 1–7 desired retentions (0.70–0.97) to estimate the daily workload at; see WorkloadEstimate.
  'study:workload': z.tuple([z.array(id), z.array(retention).min(1).max(7)]),

  // Deck ids (empty = every active deck), number of questions, then an overall time limit in ms or null.
  'exam:start': z.tuple([z.array(id), z.number().int().min(1).max(1000), z.number().int().min(1000).max(24 * 3_600_000).nullable()]),
  // Exam id, 0-based question position, the answer (option text for multiple choice), thinkMs.
  // Saves (or replaces) the answer; nothing is marked until 'exam:submit'.
  'exam:answer': z.tuple([id, z.number().int().min(0), z.string(), ms]),
  // Exam id, 0-based question position, flagged ("come back to this").
  'exam:flag': z.tuple([id, z.number().int().min(0), z.boolean()]),
  // Submits the exam and starts marking its saved, unmarked answers; returns at once (marks arrive as
  // EVENTS.examMarkProgress). On a submitted exam, retries the ones that failed.
  'exam:submit': z.tuple([id]),
  // Exam id, 0-based position: marks that answer of a submitted exam again, in the background.
  'exam:retryMark': z.tuple([id, z.number().int().min(0)]),
  'exam:list': z.tuple([]),
  'exam:get': z.tuple([id]),

  'history:marks': z.tuple([id]),
  'history:appeals': z.tuple([id]),
  'history:log': z.tuple([id]),

  'appeals:open': z.tuple([id]),
  // Exam id, 0-based position: an appeal on that marked free-text answer of a finished exam (an open one is reused).
  'appeals:openExam': z.tuple([id, z.number().int().min(0)]),
  'appeals:get': z.tuple([id]),
  // The disputed answer (a study mark or an exam answer), the card and the check set it was marked against.
  'appeals:context': z.tuple([id]),
  'appeals:send': z.tuple([id, z.string().min(1)]),
  'appeals:confirm': z.tuple([id, z.boolean()]),

  'repair:open': z.tuple([id]),
  'repair:send': z.tuple([id, z.string().min(1)]),
  'repair:apply': z.tuple([id, z.number().int().min(0).max(3), z.boolean()]),
  // One turn of the question rework chat for an unsaved MCQ draft; returns QuestionReworkTurn, stores nothing.
  'repair:reworkQuestion': z.tuple([questionReworkContext, chatTranscript]),

  // Draft cards from pasted notes; returns NotesGenerated, saves nothing. The notes limit is checked in main so the error is readable.
  'notes:generateCards': z.tuple([notesGenerateRequest]),

  // Settings Backups section. list → BackupOverview; create → a manual BackupInfo.
  'backup:list': z.tuple([]),
  'backup:create': z.tuple([]),
  // A listed backup's file name: checks it, takes a pre-restore backup, swaps it in and restarts the app.
  'backup:restore': z.tuple([z.string().min(1).max(200)]),
  // Opens a file dialog for a .db file; returns PickedBackupFile or null. Main remembers the path for backup:restoreFile.
  'backup:pickFile': z.tuple([]),
  // Restores the file last picked with backup:pickFile, like backup:restore.
  'backup:restoreFile': z.tuple([]),
  'backup:openFolder': z.tuple([]),
  // Forgets the missing-images message of the last restore (BackupOverview.restoreNotice).
  'backup:dismissRestoreNotice': z.tuple([]),

  // Stores image bytes (PNG/JPEG/GIF/WebP by magic bytes, at most 5 MB); returns the sha256 hash for mediaRef.
  'media:add': z.tuple([z.instanceof(Uint8Array).refine((b) => b.byteLength <= MEDIA_MAX_BYTES, MEDIA_TOO_LARGE)]),
  // Insert image…: opens a file dialog for an image, stores the chosen file like media:add; returns its hash or null when cancelled.
  'media:pickImage': z.tuple([]),

  // Deck package (.apkg) import. open: main asks for the file (the renderer never sends a path), reads and checks it
  // off the main thread and returns PackageImportOpened, or null when the dialog is cancelled; opening closes any open
  // package. preview: options → PackageImportPlan. commit: options, { history, mode } → PackageImportResult.
  // cancel: stops every package call in progress (each rejects as cancelled) and closes the package. close: closes it.
  'packageImport:open': z.tuple([]),
  'packageImport:preview': z.tuple([packageImportOptions]),
  'packageImport:commit': z.tuple([packageImportOptions, z.object({ history: z.boolean(), mode: z.enum(['manual', 'generate']), cancelToken: cancelToken.optional() })]),
  /** A running commit is stopped only when given the cancel token its commit request brought. */
  'packageImport:cancel': z.union([z.tuple([]), z.tuple([cancelToken.optional()])]),
  'packageImport:close': z.tuple([]),
  // A preview sample's image by hash: the media store's URL when stored, else a data: URL read from the open package
  // (nothing stored), or null. The panel draws samples before the commit stores their images.
  'packageImport:image': z.tuple([z.string().regex(/^[0-9a-f]{64}$/)]),

  // Write cards' From file… (R-043). formats: the readable extensions and the stated limits (SourceFormats).
  // open: main asks for the file in the system dialog (the renderer never sends a path), reads it in the killable
  // source reader and returns PickedSource, or null when the dialog is cancelled; a newer open cancels an older read.
  // A refusal comes back with its message and code only. cancel: stops the open in progress (it rejects as cancelled).
  'sources:formats': z.tuple([]),
  'sources:open': z.tuple([]),
  'sources:cancel': z.tuple([])
} as const

export type Channel = keyof typeof CHANNELS
export type Args<C extends Channel> = z.infer<(typeof CHANNELS)[C]>

export const EVENTS = {
  cardsChanged: 'event:cards-changed',
  calibrationProgress: 'event:calibration-progress',
  // ExamMarkProgress: one answer of a submitted exam marked or failed.
  examMarkProgress: 'event:exam-mark-progress'
} as const

/** Serialized error shape returned to the renderer. */
export interface IpcError {
  __ipcError: true
  message: string
  /** Stable machine-readable code for errors the renderer handles specially (e.g. MCQ_UNCLEAR_CODE). */
  code?: string
}
