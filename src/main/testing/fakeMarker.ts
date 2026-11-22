import type { Marker, MarkerChecks, MarkerState } from '../marker/marker'

/**
 * Deterministic fake marker for tests: a check answers yes (0.95) when every
 * keyword registered for it appears in the learner answer, otherwise no (0.05).
 */
export class KeywordMarker implements Marker {
  readonly kind = 'jev' as const
  calls = 0
  constructor(
    private rules: Record<string, string[]>,
    private version = 'fake-1'
  ) {}
  async modelVersion() {
    return this.version
  }
  async noul(state: MarkerState, checks: MarkerChecks) {
    this.calls++
    const a = state.learner_answer.toLowerCase()
    const out: Record<string, number> = {}
    for (const id of Object.keys(checks)) {
      if (id === 'is_attempt') out[id] = a.trim() ? 0.95 : 0.05
      else if (id === 'talks_to_marker') out[id] = /mark (this|me) correct/.test(a) ? 0.95 : 0.05
      else {
        const kws = this.rules[id]
        out[id] = kws && kws.every((k) => a.includes(k)) ? 0.95 : 0.05
      }
    }
    return out
  }
}
