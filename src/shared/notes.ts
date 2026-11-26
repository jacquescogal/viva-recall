/** Longest notes accepted for one draft-cards run. */
export const NOTES_MAX_CHARS = 20_000
/** Most draft cards one run returns. */
export const NOTES_MAX_DRAFTS = 20
/** Message shown when a run returned more drafts than NOTES_MAX_DRAFTS. */
export const NOTES_CAPPED_MESSAGE = `Showing the first ${NOTES_MAX_DRAFTS} drafts.`

export const notesTooLongMessage = (length: number) =>
  `Notes can be at most ${NOTES_MAX_CHARS.toLocaleString('en-US')} characters (these are ${length.toLocaleString('en-US')})`
