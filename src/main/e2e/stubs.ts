import type { ChatMessage } from '@shared/types'
import type { ChatOptions, LlmClient } from '../llm/llm'
import { LlmError } from '../llm/llm'
import type { Marker, MarkerChecks, MarkerState } from '../marker/marker'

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

/** Generator and appeal agents in e2e runs: never reach a provider, always fail with a clear message. */
export class StubLlm implements LlmClient {
  calls = 0
  async chat(_messages: ChatMessage[], _opts: ChatOptions): Promise<string> {
    this.calls++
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
