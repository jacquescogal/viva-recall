/**
 * Opt-in live run of multiple-choice option generation against a real generator model. Gated on
 * TYPESAFE_API_KEY like the other live tests, but TypeSafe serves only Jev, so the chat model comes from:
 *   GENERATOR_MODEL     (required; skipped without it), e.g. gemini-2.5-flash
 *   GENERATOR_BASE_URL  (default: Gemini's OpenAI-compatible endpoint)
 *   GENERATOR_PROVIDER  openai_compat (default) or anthropic
 *   GENERATOR_API_KEY   (may be empty when a proxy injects credentials)
 *   TYPESAFE_API_KEY=... GENERATOR_MODEL=... GENERATOR_API_KEY=... npm test -- mcqOptions.live
 */
import { describe, expect, it } from 'vitest'
import type { AgentConfig } from '@shared/types'
import { DEFAULT_CONFIG } from '../config'
import { makeLlmClient } from '../llm/llm'
import { generateMcqOptions } from './mcqOptions'

const key = process.env.TYPESAFE_API_KEY
const model = process.env.GENERATOR_MODEL

describe.skipIf(!key)('MCQ option generation live run', () => {
  if (!model) console.warn('mcqOptions.live: skipped, set GENERATOR_MODEL (and GENERATOR_API_KEY) to run it')

  it.skipIf(!model)('a question-only request returns a plausible answer and distinct wrong options', async () => {
    const cfg: AgentConfig = {
      provider: process.env.GENERATOR_PROVIDER === 'anthropic' ? 'anthropic' : 'openai_compat',
      baseUrl: process.env.GENERATOR_BASE_URL ?? DEFAULT_CONFIG.agents.generator.baseUrl,
      model: model!
    }
    const llm = makeLlmClient(cfg, process.env.GENERATOR_API_KEY ?? '')
    const res = await generateMcqOptions(llm, { question: 'Which planet in the Solar System is the largest?', wrong: [], slots: 4 })
    console.log(JSON.stringify(res))
    expect(res.answer.toLowerCase()).toContain('jupiter')
    expect(res.wrong).toHaveLength(3)
    const all = [res.answer, ...res.wrong].map((s) => s.toLowerCase())
    expect(new Set(all).size).toBe(4)
    expect(res.wrong.every((w) => w.trim().length > 0)).toBe(true)
  }, 180_000)
})
