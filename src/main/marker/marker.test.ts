import { describe, expect, it } from 'vitest'
import { JevMarker } from './jev'
import { LayaMarker } from './laya'
import { MarkerError } from './marker'

const checks = {
  kp1: { instructions: 'Does `learner_answer` say X?', criteria: { true: 'says X', false: 'says Y' } }
}
const state = { question: 'q?', learner_answer: 'a' }

function recorder(responses: { status: number; body: unknown; headers?: Record<string, string> }[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const r = responses.shift()!
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), {
      status: r.status,
      headers: r.headers
    })
  }) as unknown as typeof fetch
  return { calls, impl }
}

// Recorded from the TypeSafe docs' Noul response example shape.
const okBody = { model: 'jev-1.14.0', answers: { kp1: { type: 'noul', noul: 0.93 } }, usage: { input_tokens: 10, output_tokens: 1 } }

describe('JevMarker', () => {
  it('sends the documented request shape and parses answers.<id>.noul', async () => {
    const { calls, impl } = recorder([{ status: 200, body: okBody }])
    const m = new JevMarker('sk-test', 'jev-1.14.0', impl)
    expect(await m.noul(state, checks)).toEqual({ kp1: 0.93 })
    expect(calls[0].url).toBe('https://api.typesafe.ai/v1/systemone')
    expect((calls[0].init.headers as any).Authorization).toBe('Bearer sk-test')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      model: 'jev-1.14.0',
      state,
      questions: { kp1: { type: 'noul', instructions: checks.kp1.instructions, criteria: checks.kp1.criteria } }
    })
  })

  it('reports auth errors as errors, never as a no', async () => {
    const { impl } = recorder([{ status: 401, body: { detail: 'bad key' } }])
    await expect(new JevMarker('x', 'jev-1.14.0', impl).noul(state, checks)).rejects.toMatchObject({ kind: 'auth' })
  })

  it('retries 429 honouring retry-after', async () => {
    const { calls, impl } = recorder([
      { status: 429, body: {}, headers: { 'retry-after': '0.01' } },
      { status: 200, body: okBody }
    ])
    expect(await new JevMarker('x', 'jev-1.14.0', impl).noul(state, checks)).toEqual({ kp1: 0.93 })
    expect(calls).toHaveLength(2)
  })

  it('rejects a response missing a check', async () => {
    const { impl } = recorder([{ status: 200, body: { answers: {} } }])
    await expect(new JevMarker('x', 'jev-1.14.0', impl).noul(state, checks)).rejects.toBeInstanceOf(MarkerError)
  })
})

describe('LayaMarker', () => {
  // Response recorded from laya-mlx 0.8.1 with LAYA_JEV_STRICT=1.
  const layaBody = { model: 'laya-rl-agent', answers: { kp1: { type: 'noul', noul: 0.3747 } }, usage: { input_tokens: 407, output_tokens: 0 } }

  it('posts to <base>/v1/systemone without auth, pinning the checkpoint', async () => {
    const { calls, impl } = recorder([{ status: 200, body: layaBody }])
    const m = new LayaMarker('http://localhost:8000/', 'english', impl)
    expect(await m.noul(state, checks)).toEqual({ kp1: 0.3747 })
    expect(calls[0].url).toBe('http://localhost:8000/v1/systemone')
    expect((calls[0].init.headers as any).Authorization).toBeUndefined()
    expect(JSON.parse(calls[0].init.body as string).model).toBe('english')
  })

  it('keys the model version on checkpoint + revision from /health', async () => {
    const { calls, impl } = recorder([
      { status: 200, body: { status: 'ok', revisions: { english: 'fd4f9dbcf4fde222fd43174bdd4c3b08b789e4e1', multilingual: null } } }
    ])
    expect(await new LayaMarker('http://localhost:8000', 'english', impl).modelVersion()).toBe('english@fd4f9dbcf4fd')
    expect(calls[0].url).toBe('http://localhost:8000/health')
    const r2 = recorder([{ status: 200, body: { revisions: { multilingual: null } } }])
    expect(await new LayaMarker('http://localhost:8000', 'multilingual', r2.impl).modelVersion()).toBe('multilingual@local')
  })

  it('unreachable server is an unavailable error', async () => {
    const impl = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    await expect(new LayaMarker('http://localhost:8000', 'english', impl).noul(state, checks)).rejects.toMatchObject({
      kind: 'unavailable'
    })
  })
})
