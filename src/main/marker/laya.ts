import { MarkerError, SystemOneMarker } from './marker'

export const LAYA_CHECKPOINTS = ['english', 'multilingual', 'typed-decisions'] as const

/**
 * Laya via a user-run server (`laya-serve` or `laya-mlx-serve`).
 *
 * Verified against laya-mlx 0.8.1 (task 3.1): POST /v1/systemone accepts the Jev request
 * unchanged and returns `answers.<id>.noul`. There is no /models route, and the response's
 * `model` is a generic agent name, while the server auto-routes each request between several
 * checkpoints. So the checkpoint is pinned with the request's `model` field, and the marker
 * profile key is that checkpoint plus its revision from GET /health.
 */
export class LayaMarker extends SystemOneMarker {
  readonly kind = 'laya' as const
  private cachedVersion?: string

  constructor(
    private baseUrl: string,
    private checkpoint: string,
    fetchImpl?: typeof fetch
  ) {
    super(fetchImpl, 60_000)
  }

  private get root() {
    return this.baseUrl.replace(/\/+$/, '')
  }
  protected endpoint() {
    return `${this.root}/v1/systemone`
  }
  protected headers() {
    return {}
  }
  protected async requestModel() {
    return this.checkpoint
  }

  /** `<checkpoint>@<revision>` from GET /health; revision falls back to "local". */
  async modelVersion(): Promise<string> {
    if (this.cachedVersion) return this.cachedVersion
    let res: Response
    try {
      res = await this.fetchImpl(`${this.root}/health`, { signal: AbortSignal.timeout(5000) })
    } catch (e) {
      throw new MarkerError(
        'unavailable',
        `cannot reach the Laya server at ${this.root}. Start laya-serve (or laya-mlx-serve) first. (${(e as Error).message})`
      )
    }
    if (!res.ok) throw new MarkerError('unavailable', `Laya server at ${this.root} returned ${res.status} for /health`)
    const json: any = await res.json().catch(() => null)
    const revision = json?.revisions?.[this.checkpoint]
    return (this.cachedVersion = `${this.checkpoint}@${typeof revision === 'string' ? revision.slice(0, 12) : 'local'}`)
  }
}
