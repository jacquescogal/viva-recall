import { describe, expect, it } from 'vitest'
import { AnthropicClient, extractJsonObject, OpenAICompatClient } from './llm'

function fake(body: unknown, status = 200) {
  const calls: any[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string), headers: init.headers })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe('extractJsonObject', () => {
  it('handles fences and prose', () => {
    expect(extractJsonObject('Here:\n```json\n{"a": {"b": "}"}}\n```')).toEqual({ a: { b: '}' } })
    expect(extractJsonObject('ok {"x":1} trailing')).toEqual({ x: 1 })
  })
  it('throws without JSON', () => {
    expect(() => extractJsonObject('nothing')).toThrow()
  })
})

describe('OpenAICompatClient', () => {
  it('posts chat completions with system message and json mode', async () => {
    const { calls, impl } = fake({ choices: [{ message: { content: '{"ok":true}' } }] })
    const c = new OpenAICompatClient(
      { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-2.5-flash', apiKey: 'k' },
      impl
    )
    expect(await c.chat([{ role: 'user', content: 'hi' }], { system: 'sys', json: true })).toBe('{"ok":true}')
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')
    expect(calls[0].body.messages[0]).toEqual({ role: 'system', content: 'sys' })
    expect(calls[0].body.response_format).toEqual({ type: 'json_object' })
  })
})

describe('AnthropicClient', () => {
  it('posts messages with x-api-key', async () => {
    const { calls, impl } = fake({ content: [{ type: 'text', text: 'hello' }] })
    const c = new AnthropicClient({ baseUrl: '', model: 'claude-sonnet-5-5', apiKey: 'k' }, impl)
    expect(await c.chat([{ role: 'user', content: 'hi' }], { system: 'sys' })).toBe('hello')
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages')
    expect(calls[0].headers['x-api-key']).toBe('k')
    expect(calls[0].body.system).toBe('sys')
  })
})
