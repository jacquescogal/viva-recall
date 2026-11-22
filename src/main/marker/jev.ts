import { SystemOneMarker } from './marker'

export const TYPESAFE_BASE_URL = 'https://api.typesafe.ai'

/** Jev via the hosted TypeSafe API. The pinned model version is sent on every request. */
export class JevMarker extends SystemOneMarker {
  readonly kind = 'jev' as const

  constructor(
    private apiKey: string,
    private model: string,
    fetchImpl?: typeof fetch,
    private baseUrl = TYPESAFE_BASE_URL
  ) {
    super(fetchImpl)
  }

  protected endpoint() {
    return `${this.baseUrl}/v1/systemone`
  }
  protected headers() {
    return { Authorization: `Bearer ${this.apiKey}` }
  }
  protected async requestModel() {
    return this.model
  }
  async modelVersion() {
    return this.model
  }
}
