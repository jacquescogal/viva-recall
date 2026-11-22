import type { Check } from '@shared/checkSet'
import type { MarkerKind } from '@shared/types'

export type MarkerState = { question: string; learner_answer: string }
export type MarkerChecks = Record<string, Omit<Check, 'id'>>

export class MarkerError extends Error {
  constructor(
    readonly kind: 'unavailable' | 'auth' | 'bad_response' | 'rate_limited',
    message: string,
    readonly retryAfterMs?: number
  ) {
    super(message)
    this.name = 'MarkerError'
  }
}

export interface Marker {
  readonly kind: MarkerKind
  /** The model version that will answer (used to key marker profiles). */
  modelVersion(): Promise<string>
  /** Returns p(yes) for every check id. Never returns a value for a failed call. */
  noul(state: MarkerState, checks: MarkerChecks): Promise<Record<string, number>>
}

type FetchLike = typeof fetch

/**
 * Shared implementation of POST /v1/systemone with Noul questions.
 * Request:  { model, state, questions: { [id]: { type: 'noul', instructions, criteria: { true, false } } } }
 * Response: { model, answers: { [id]: { type: 'noul', noul: number } }, usage }
 */
export abstract class SystemOneMarker implements Marker {
  abstract readonly kind: MarkerKind
  protected abstract endpoint(): string
  protected abstract headers(): Record<string, string>
  protected abstract requestModel(): Promise<string | undefined>
  abstract modelVersion(): Promise<string>

  constructor(
    protected fetchImpl: FetchLike = fetch,
    protected timeoutMs = 30_000,
    protected maxRetries = 3
  ) {}

  async noul(state: MarkerState, checks: MarkerChecks): Promise<Record<string, number>> {
    const questions = Object.fromEntries(
      Object.entries(checks).map(([id, c]) => [
        id,
        { type: 'noul', instructions: c.instructions, criteria: { true: c.criteria.true, false: c.criteria.false } }
      ])
    )
    const model = await this.requestModel()
    const body = JSON.stringify({ ...(model ? { model } : {}), state, questions })

    for (let attempt = 0; ; attempt++) {
      try {
        const json = await this.post(body)
        return this.parse(json, Object.keys(checks))
      } catch (e) {
        if (e instanceof MarkerError && e.kind === 'rate_limited' && attempt < this.maxRetries) {
          await sleep(e.retryAfterMs ?? 1000 * 2 ** attempt)
          continue
        }
        throw e
      }
    }
  }

  protected async post(body: string): Promise<unknown> {
    let res: Response
    try {
      res = await this.fetchImpl(this.endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.headers() },
        body,
        signal: AbortSignal.timeout(this.timeoutMs)
      })
    } catch (e) {
      throw new MarkerError('unavailable', `cannot reach ${this.kind} at ${this.endpoint()}: ${(e as Error).message}`)
    }
    if (res.status === 401 || res.status === 403) {
      throw new MarkerError('auth', `${this.kind} rejected the API key (${res.status})`)
    }
    if (res.status === 429 || res.status === 529) {
      const ra = Number(res.headers.get('retry-after'))
      throw new MarkerError('rate_limited', `${this.kind} is rate limited or overloaded (${res.status})`, ra ? ra * 1000 : undefined)
    }
    const text = await res.text()
    if (!res.ok) throw new MarkerError('bad_response', `${this.kind} returned ${res.status}: ${text.slice(0, 500)}`)
    try {
      return JSON.parse(text)
    } catch {
      throw new MarkerError('bad_response', `${this.kind} returned non-JSON: ${text.slice(0, 200)}`)
    }
  }

  protected parse(json: unknown, ids: string[]): Record<string, number> {
    const answers = (json as any)?.answers
    if (!answers || typeof answers !== 'object') throw new MarkerError('bad_response', `${this.kind} response has no answers`)
    const out: Record<string, number> = {}
    for (const id of ids) {
      const p = answers[id]?.noul
      if (typeof p !== 'number' || p < 0 || p > 1) {
        throw new MarkerError('bad_response', `${this.kind} returned no probability for "${id}"`)
      }
      out[id] = p
    }
    return out
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
