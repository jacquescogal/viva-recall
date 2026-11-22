import type { AgentConfig, ChatMessage } from '@shared/types'
import { sleep } from '../marker/marker'

export class LlmError extends Error {
  constructor(
    readonly kind: 'unavailable' | 'auth' | 'rate_limited' | 'bad_response',
    message: string,
    readonly retryAfterMs?: number
  ) {
    super(message)
    this.name = 'LlmError'
  }
}

export interface ChatOptions {
  system: string
  /** Ask the provider for a JSON object when it supports it. */
  json?: boolean
  maxTokens?: number
}

export interface LlmClient {
  chat(messages: ChatMessage[], opts: ChatOptions): Promise<string>
}

type FetchLike = typeof fetch

async function request(fetchImpl: FetchLike, url: string, init: RequestInit, label: string): Promise<any> {
  let res: Response
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(180_000) })
  } catch (e) {
    throw new LlmError('unavailable', `cannot reach ${label}: ${(e as Error).message}`)
  }
  const text = await res.text()
  if (res.status === 401 || res.status === 403) throw new LlmError('auth', `${label} rejected the API key: ${text.slice(0, 300)}`)
  if (res.status === 429 || res.status === 529 || res.status >= 500) {
    const ra = Number(res.headers.get('retry-after'))
    throw new LlmError('rate_limited', `${label} returned ${res.status}: ${text.slice(0, 300)}`, ra ? ra * 1000 : undefined)
  }
  if (!res.ok) throw new LlmError('bad_response', `${label} returned ${res.status}: ${text.slice(0, 500)}`)
  try {
    return JSON.parse(text)
  } catch {
    throw new LlmError('bad_response', `${label} returned non-JSON`)
  }
}

/** Retries rate limits and 5xx with exponential backoff, honouring retry-after. */
export async function withBackoff<T>(fn: () => Promise<T>, maxRetries = 4): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (e) {
      if (e instanceof LlmError && e.kind === 'rate_limited' && attempt < maxRetries) {
        await sleep(e.retryAfterMs ?? Math.min(30_000, 1000 * 2 ** attempt))
        continue
      }
      throw e
    }
  }
}

/** OpenAI-compatible Chat Completions: OpenAI, Gemini (/v1beta/openai), OpenRouter, Ollama, LM Studio. */
export class OpenAICompatClient implements LlmClient {
  constructor(
    private cfg: { baseUrl: string; model: string; apiKey: string },
    private fetchImpl: FetchLike = fetch
  ) {}

  async chat(messages: ChatMessage[], opts: ChatOptions): Promise<string> {
    const url = `${this.cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`
    const body: any = {
      model: this.cfg.model,
      messages: [{ role: 'system', content: opts.system }, ...messages],
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {})
    }
    const send = (b: any) =>
      request(
        this.fetchImpl,
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(this.cfg.apiKey ? { Authorization: `Bearer ${this.cfg.apiKey}` } : {}) },
          body: JSON.stringify(b)
        },
        `${this.cfg.model} at ${this.cfg.baseUrl}`
      )
    let json: any
    try {
      json = await withBackoff(() => send(opts.json ? { ...body, response_format: { type: 'json_object' } } : body))
    } catch (e) {
      // Some compatible servers reject response_format; retry once without it.
      if (opts.json && e instanceof LlmError && e.kind === 'bad_response') json = await withBackoff(() => send(body))
      else throw e
    }
    const content = json?.choices?.[0]?.message?.content
    if (typeof content !== 'string') throw new LlmError('bad_response', 'response has no message content')
    return content
  }
}

export class AnthropicClient implements LlmClient {
  constructor(
    private cfg: { baseUrl: string; model: string; apiKey: string },
    private fetchImpl: FetchLike = fetch
  ) {}

  async chat(messages: ChatMessage[], opts: ChatOptions): Promise<string> {
    const base = (this.cfg.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '')
    const json = await withBackoff(() =>
      request(
        this.fetchImpl,
        `${base}/v1/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.cfg.apiKey,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify({
            model: this.cfg.model,
            max_tokens: opts.maxTokens ?? 8192,
            system: opts.json ? `${opts.system}\n\nRespond with a single JSON object and nothing else.` : opts.system,
            messages
          })
        },
        `${this.cfg.model} (Anthropic)`
      )
    )
    const text = (json?.content ?? [])
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('')
    if (!text) throw new LlmError('bad_response', 'response has no text content')
    return text
  }
}

export function makeLlmClient(cfg: AgentConfig, apiKey: string, fetchImpl?: FetchLike): LlmClient {
  return cfg.provider === 'anthropic'
    ? new AnthropicClient({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey }, fetchImpl)
    : new OpenAICompatClient({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey }, fetchImpl)
}

/** Pull the first JSON object out of model output (handles ```json fences and surrounding prose). */
export function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json|proposal)?\s*([\s\S]*?)```/)
  const candidates = [fenced?.[1], text]
  for (const c of candidates) {
    if (!c) continue
    const start = c.indexOf('{')
    if (start < 0) continue
    let depth = 0
    let inStr = false
    let esc = false
    for (let i = start; i < c.length; i++) {
      const ch = c[i]
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') inStr = false
        continue
      }
      if (ch === '"') inStr = true
      else if (ch === '{') depth++
      else if (ch === '}' && --depth === 0) {
        try {
          return JSON.parse(c.slice(start, i + 1))
        } catch {
          break
        }
      }
    }
  }
  throw new LlmError('bad_response', 'no JSON object found in model output')
}
