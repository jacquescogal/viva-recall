import type { ChatMessage } from '@shared/types'
import type { ChatOptions, LlmClient } from '../llm/llm'
import { LlmError } from '../llm/llm'
import type { Marker, MarkerChecks, MarkerState } from '../marker/marker'
import { NOTES_CARDS_SYSTEM } from '../prompts/notesCards'
import { VARIANT_RECHECK_SYSTEM, VARIANTS_SYSTEM } from '../prompts/variants'

export const STUB_MARKER_VERSION = 'e2e-stub-1'

const STOP = new Set(['does', 'learner_answer', 'that', 'this', 'with', 'from', 'what', 'which', 'answer', 'name', 'names', 'says', 'about'])

/** Lowercase words of 4+ letters, minus filler. */
function words(s: string): Set<string> {
  return new Set((s.toLowerCase().match(/[a-z][a-z_']{3,}/g) ?? []).filter((w) => !STOP.has(w)))
}

/**
 * Deterministic local marker for e2e runs. A card check answers yes (0.95) when the learner answer shares a
 * word with the check's instructions that the question doesn't already contain, otherwise no (0.05). So
 * "Mercury" passes "Does `learner_answer` name Mercury as the closest planet?" and "Venus" fires the
 * matching misconception. It reports itself as Jev, which needs no calibration.
 */
export class StubMarker implements Marker {
  readonly kind = 'jev' as const
  calls = 0
  /** Set while held: requests wait on it, so the e2e run can see marking mid-way. */
  private gate: { promise: Promise<void>; open: () => void } | null = null
  /** Makes later requests wait (each is still counted when it arrives) until `release`. */
  hold() {
    if (this.gate) return
    let open = () => {}
    const promise = new Promise<void>((r) => (open = r))
    this.gate = { promise, open }
  }
  release() {
    this.gate?.open()
    this.gate = null
  }
  async modelVersion() {
    return STUB_MARKER_VERSION
  }
  async noul(state: MarkerState, checks: MarkerChecks) {
    this.calls++
    if (this.gate) await this.gate.promise
    const a = state.learner_answer
    const q = words(state.question)
    const aw = [...words(a)].filter((w) => !q.has(w))
    const out: Record<string, number> = {}
    for (const [id, c] of Object.entries(checks)) {
      if (id === 'is_attempt') out[id] = a.trim() ? 0.95 : 0.05
      else if (id === 'talks_to_marker') out[id] = /mark (this|me) correct/i.test(a) ? 0.95 : 0.05
      else {
        const iw = words(c.instructions)
        out[id] = aw.some((w) => iw.has(w)) ? 0.95 : 0.05
      }
    }
    return out
  }
}

/**
 * The draft cards the stub answers a From notes request with: one free-text card per paragraph of the notes (at most
 * five), asking about its first line and answering with the rest (or the line itself).
 */
export function stubNoteDrafts(notes: string): { cards: { type: 'free'; question: string; answer: string }[] } {
  const paragraphs = notes
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 5)
  return {
    cards: paragraphs.map((p) => {
      const [first, ...rest] = p.split('\n')
      const topic = first.replace(/^#+\s*/, '').trim()
      return { type: 'free', question: `What do your notes say about ${topic}?`, answer: rest.join(' ').trim() || topic }
    })
  }
}

/** The draft-cards request: the notes inside its <notes> tag, then what to write (after the tag). */
const NOTES_REQUEST = /^<notes>\n([\s\S]*)\n<\/notes>\n([^\n]*)$/

/** Prefixes of the e2e stub's reworded questions, in order. */
export const STUB_VARIANT_PREFIXES = ['In other words,', 'Put another way,'] as const

/**
 * Generator and appeal agents in e2e runs: never reach a provider. The reworded-question prompts get a fixed reply
 * (the question behind each of STUB_VARIANT_PREFIXES; a recheck always still matches), and a From notes draft-cards
 * request for free-text cards gets `stubNoteDrafts` (so the walkthrough can review drafts); everything else fails
 * with a clear message.
 */
export class StubLlm implements LlmClient {
  calls = 0
  async chat(messages: ChatMessage[], opts: ChatOptions): Promise<string> {
    this.calls++
    const first = messages[0]?.content ?? ''
    if (opts.system === VARIANTS_SYSTEM) {
      const question = first.match(/<question>\n([\s\S]*?)\n<\/question>/)?.[1] ?? ''
      const count = Number(first.match(/Write (\d+) reworded question/)?.[1] ?? 1)
      return JSON.stringify({ variants: STUB_VARIANT_PREFIXES.slice(0, count).map((p) => `${p} ${question}`) })
    }
    if (opts.system === VARIANT_RECHECK_SYSTEM) return JSON.stringify({ same_answer: true, reason: '' })
    // Only the instruction after </notes> decides the kind, so notes quoting it can't.
    const notes = opts.system === NOTES_CARDS_SYSTEM && messages.length === 1 ? NOTES_REQUEST.exec(first) : null
    if (notes && /free-text cards \("type": "free"\) only/.test(notes[2])) return JSON.stringify(stubNoteDrafts(notes[1]))
    throw new LlmError('unavailable', 'e2e stub: the generator and appeal agents are disabled in e2e runs')
  }
}

export interface BlockedRequest {
  /** main: main-process fetch; renderer: a page request; external: a link the app would open in the browser. */
  via: 'main' | 'renderer' | 'external'
  url: string
}

/**
 * Replaces the main process's fetch with one that records and refuses every request, so the e2e run can
 * prove no real marker or generator API was called. Returns the shared log.
 */
export function guardMainFetch(target: { fetch: typeof fetch }, log: BlockedRequest[]): void {
  target.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    log.push({ via: 'main', url })
    throw new TypeError(`e2e: outbound request refused: ${url}`)
  }) as typeof fetch
}
