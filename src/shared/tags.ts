/**
 * Card tag rules, shared by the main process (TagService, importers) and the renderer (tag fields, filters).
 *
 * A tag is one word of text: no whitespace, at most TAG_MAX_CHARS characters (code points). Tags are flat
 * (`bio::cells` is literal text) and compare case-insensitively by `tagKey`, which folds ASCII letters only so it
 * agrees with SQLite's `lower()` used by the card_tags indexes. A card holds each tag once, keeping the first
 * spelling it was given, and at most TAGS_PER_CARD_MAX tags.
 */

/** Longest tag, in characters (code points). */
export const TAG_MAX_CHARS = 40
/** Most tags one card can carry. */
export const TAGS_PER_CARD_MAX = 20

/** A tag list that breaks a tag rule; `message` is readable as is. */
export class TagError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TagError'
  }
}

/** One tag in use and how many cards carry it (`tags:list`). */
export interface TagCount {
  /** The spelling most cards use. */
  tag: string
  count: number
}

/** The key tags compare by: ASCII letters lower-cased (as SQLite's `lower()`), everything else as is. */
export function tagKey(tag: string): string {
  return tag.replace(/[A-Z]/g, (c) => c.toLowerCase())
}

/** Whether two tags are the same tag (case-insensitive, as `tagKey`). */
export function sameTag(a: string, b: string): boolean {
  return tagKey(a) === tagKey(b)
}

/** Orders tags by `tagKey`, ties by code unit; returns a new array. */
export function sortTags(tags: readonly string[]): string[] {
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return [...tags].sort((a, b) => cmp(tagKey(a), tagKey(b)) || cmp(a, b))
}

const tooMany = (n: number, max: number) => `A card can have at most ${max} tags (this would give it ${n})`

/**
 * Checks and cleans a tag list: trims each entry, ignores blanks, refuses an entry containing whitespace or longer
 * than TAG_MAX_CHARS, drops case-insensitive duplicates keeping the first spelling, and refuses more than `max` tags
 * (default TAGS_PER_CARD_MAX; pass Infinity when the list is not one card's whole set, e.g. tags to remove).
 * Keeps the given order. Throws TagError with a readable message.
 */
export function normaliseTags(tags: readonly string[], opts: { max?: number } = {}): string[] {
  const max = opts.max ?? TAGS_PER_CARD_MAX
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of tags) {
    const tag = raw.trim()
    if (!tag) continue
    if (/\s/.test(tag)) throw new TagError(`Tags can’t contain spaces: “${tag}”`)
    if ([...tag].length > TAG_MAX_CHARS) throw new TagError(`Tags can be at most ${TAG_MAX_CHARS} characters: “${tag}”`)
    const key = tagKey(tag)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
  }
  if (out.length > max) throw new TagError(tooMany(out.length, max))
  return out
}

/** Splits tag text on whitespace, then checks and cleans it as `normaliseTags`. `'  a  b A '` → `['a', 'b']`. */
export function parseTags(text: string, opts: { max?: number } = {}): string[] {
  return normaliseTags(text.split(/\s+/), opts)
}

/** `normaliseTags`'s complaint about `tags`, or null when they are fine; for forms that show errors inline. */
export function tagProblem(tags: readonly string[], opts: { max?: number } = {}): string | null {
  try {
    normaliseTags(tags, opts)
    return null
  } catch (e) {
    if (e instanceof TagError) return e.message
    throw e
  }
}

/**
 * A card's tags after adding `added` (already normalised): existing spellings win, new tags are appended.
 * Throws TagError when the result would exceed TAGS_PER_CARD_MAX.
 */
export function mergeTags(existing: readonly string[], added: readonly string[]): string[] {
  const keys = new Set(existing.map(tagKey))
  const out = [...existing, ...added.filter((t) => !keys.has(tagKey(t)) && keys.add(tagKey(t)))]
  if (out.length > TAGS_PER_CARD_MAX) throw new TagError(tooMany(out.length, TAGS_PER_CARD_MAX))
  return out
}

/**
 * Typed tag text read once, for a form that checks it inline and saves it: the tags `parseTags` gives, or the problem
 * `tagProblem` names (then `tags` is null), so the check and the save can't disagree.
 */
export function readTagText(text: string, opts: { max?: number } = {}): { tags: string[]; problem: null } | { tags: null; problem: string } {
  try {
    return { tags: parseTags(text, opts), problem: null }
  } catch (e) {
    if (e instanceof TagError) return { tags: null, problem: e.message }
    throw e
  }
}
