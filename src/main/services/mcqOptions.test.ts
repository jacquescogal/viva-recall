import { describe, expect, it } from 'vitest'
import { MCQ_UNCLEAR_CODE, mcqUnclearMessage, mcqUnclearReason } from '@shared/mcq'
import type { ChatMessage } from '@shared/types'
import type { AppContext } from '../context'
import { buildHandlers, toIpcError } from '../ipc'
import type { ChatOptions, LlmClient } from '../llm/llm'
import { MCQ_OPTIONS_SYSTEM } from '../prompts/mcqOptions'
import { memoryRepo } from '../testing/helpers'
import { generateMcqOptions, McqGenerationError, McqUnclearQuestionError } from './mcqOptions'

type Call = { messages: ChatMessage[]; opts: ChatOptions }

const scripted = (outputs: string[]): LlmClient & { calls: Call[] } => ({
  calls: [],
  async chat(messages, opts) {
    this.calls.push({ messages: [...messages], opts })
    return outputs.shift() ?? '{}'
  }
})

const planets = { question: 'Which planet is largest?', answer: 'Jupiter', wrong: ['Mars'], slots: 2 }

describe('generateMcqOptions', () => {
  it('fills the wrong-option slots for a given answer, trimmed', async () => {
    const llm = scripted([JSON.stringify({ wrong: [' Saturn ', 'Neptune'] })])
    expect(await generateMcqOptions(llm, planets)).toEqual({ answer: 'Jupiter', wrong: ['Saturn', 'Neptune'] })
    expect(llm.calls).toHaveLength(1)
    expect(llm.calls[0].opts).toEqual({ system: MCQ_OPTIONS_SYSTEM, json: true })
    const prompt = llm.calls[0].messages[0].content
    expect(prompt).toContain('Which planet is largest?')
    expect(prompt).toContain('Jupiter')
    expect(prompt).toContain('- Mars')
    expect(prompt).toContain('Write 2 new wrong options.')
  })

  it('ignores an answer the model returns when the user gave one', async () => {
    const llm = scripted([JSON.stringify({ answer: 'Saturn', wrong: ['Saturn', 'Neptune'] })])
    expect(await generateMcqOptions(llm, planets)).toEqual({ answer: 'Jupiter', wrong: ['Saturn', 'Neptune'] })
  })

  it('generates the answer too when only the question is given, keeping it separate', async () => {
    const llm = scripted(['```json\n{"answer": " Jupiter", "wrong": ["Saturn"]}\n```'])
    const res = await generateMcqOptions(llm, { question: 'Which planet is largest?', wrong: [], slots: 2 })
    expect(res).toEqual({ answer: 'Jupiter', wrong: ['Saturn'] })
    expect(llm.calls[0].messages[0].content).toContain('Write the correct answer and 1 new wrong option.')
    expect(llm.calls[0].messages[0].content).not.toContain('<correct_answer>')
  })

  it('treats a blank answer as missing', async () => {
    const llm = scripted([JSON.stringify({ answer: 'Jupiter', wrong: ['Saturn'] })])
    expect(await generateMcqOptions(llm, { question: 'Q?', answer: '  ', wrong: [], slots: 2 })).toEqual({ answer: 'Jupiter', wrong: ['Saturn'] })
  })

  it('retries once with the errors when the reply repeats the answer or an existing option', async () => {
    const llm = scripted([JSON.stringify({ wrong: ['jupiter', ' MARS '] }), JSON.stringify({ wrong: ['Saturn', 'Neptune'] })])
    expect(await generateMcqOptions(llm, planets)).toEqual({ answer: 'Jupiter', wrong: ['Saturn', 'Neptune'] })
    expect(llm.calls).toHaveLength(2)
    const repair = llm.calls[1].messages
    expect(repair).toHaveLength(3)
    expect(repair[1].role).toBe('assistant')
    expect(repair[2].content).toContain('"jupiter" is the correct answer')
    expect(repair[2].content).toContain('"MARS" is already one of the existing wrong options')
  })

  it('retries on a wrong count, repeats among the new options and non-JSON output', async () => {
    const counted = scripted([JSON.stringify({ wrong: ['Saturn'] }), JSON.stringify({ wrong: ['Saturn', 'Neptune'] })])
    await generateMcqOptions(counted, planets)
    expect(counted.calls[1].messages[2].content).toContain('exactly 2 option(s), got 1')

    const repeated = scripted([JSON.stringify({ wrong: ['Saturn', 'saturn'] }), JSON.stringify({ wrong: ['Saturn', 'Neptune'] })])
    await generateMcqOptions(repeated, planets)
    expect(repeated.calls[1].messages[2].content).toContain('"saturn" is listed more than once')

    const garbage = scripted(['sorry', JSON.stringify({ wrong: ['Saturn', 'Neptune'] })])
    await generateMcqOptions(garbage, planets)
    expect(garbage.calls[1].messages[2].content).toContain('output was not a JSON object')
  })

  it('rejects readably when the reply is invalid twice', async () => {
    const llm = scripted([JSON.stringify({ wrong: ['Jupiter', 'Saturn'] }), JSON.stringify({ wrong: ['Mars', 'Saturn'] })])
    const err = await generateMcqOptions(llm, planets).catch((e) => e)
    expect(err).toBeInstanceOf(McqGenerationError)
    expect(err.message).toMatch(/invalid twice/)
    expect(err.message).toContain('"Mars" is already one of the existing wrong options')
    expect(llm.calls).toHaveLength(2)
  })

  it('rejects with an unclear-question error when the model declines, without retrying', async () => {
    const llm = scripted([JSON.stringify({ unclear: 'It is not clear which war the question means.' })])
    const err = await generateMcqOptions(llm, { question: 'When did it end?', wrong: [], slots: 3 }).catch((e) => e)
    expect(err).toBeInstanceOf(McqUnclearQuestionError)
    expect(err.message).toBe('This question is too unclear to suggest options: It is not clear which war the question means.')
    expect(llm.calls).toHaveLength(1)
  })

  it('refuses bad requests without asking the model', async () => {
    const cases: [Parameters<typeof generateMcqOptions>[1], RegExp][] = [
      [{ question: 'Q?', answer: 'A', wrong: ['B', 'C'], slots: 2 }, /at most 4 options/],
      [{ question: 'Q?', wrong: [], slots: 5 }, /at most 4 options/],
      [{ question: '   ', answer: 'A', wrong: [], slots: 1 }, /Write a question/],
      [{ question: 'Q?', answer: 'A', wrong: [], slots: 0 }, /no empty options/],
      [{ question: 'Q?', answer: 'A', wrong: [' '], slots: 1 }, /can’t be blank/],
      [{ question: 'Q?', answer: 'A', wrong: ['a'], slots: 1 }, /“a” is listed more than once/],
      [{ question: 'Q?', answer: 'A', wrong: ['B', ' b'], slots: 1 }, /“b” is listed more than once/]
    ]
    for (const [req, msg] of cases) {
      const llm = scripted([])
      await expect(generateMcqOptions(llm, req)).rejects.toThrow(msg)
      expect(llm.calls).toHaveLength(0)
    }
  })

  it('retries when a generated option or answer is longer than 2000 characters', async () => {
    const long = 'x'.repeat(2001)
    const llm = scripted([JSON.stringify({ wrong: [long, 'Neptune'] }), JSON.stringify({ wrong: ['Saturn', 'Neptune'] })])
    expect(await generateMcqOptions(llm, planets)).toEqual({ answer: 'Jupiter', wrong: ['Saturn', 'Neptune'] })
    expect(llm.calls[1].messages[2].content).toContain('longer than 2000 characters')

    const answer = scripted([JSON.stringify({ answer: long, wrong: ['B'] }), JSON.stringify({ answer: long, wrong: ['B'] })])
    await expect(generateMcqOptions(answer, { question: 'Q?', wrong: [], slots: 2 })).rejects.toThrow(/at most 2000 characters/)
    expect(answer.calls).toHaveLength(2)
  })

  it('allows filling up to exactly 4 options', async () => {
    const llm = scripted([JSON.stringify({ wrong: ['C'] })])
    expect(await generateMcqOptions(llm, { question: 'Q?', answer: 'A', wrong: ['B', 'D'], slots: 1 })).toEqual({ answer: 'A', wrong: ['C'] })
  })
})

describe('mcq:generateOptions handler', () => {
  it('rejects readably on a decline and saves nothing', async () => {
    const repo = memoryRepo()
    const deck = repo.createDeck('Planets')
    const llm = scripted([JSON.stringify({ unclear: 'It is not clear what "it" refers to.' })])
    const ctx = { repo, llm: (agent: string) => (agent === 'generator' ? llm : scripted([])) } as unknown as AppContext
    const handlers = buildHandlers(ctx, () => undefined)
    await expect(handlers['mcq:generateOptions']({ question: 'What is it?', wrong: [], slots: 3 })).rejects.toThrow(
      'This question is too unclear to suggest options: It is not clear what "it" refers to.'
    )
    expect(repo.listCards(deck.id)).toHaveLength(0)
  })

  it('returns the generated options for the draft without creating a card', async () => {
    const repo = memoryRepo()
    const deck = repo.createDeck('Planets')
    const llm = scripted([JSON.stringify({ wrong: ['Saturn', 'Neptune'] })])
    const handlers = buildHandlers({ repo, llm: () => llm } as unknown as AppContext, () => undefined)
    expect(await handlers['mcq:generateOptions'](planets)).toEqual({ answer: 'Jupiter', wrong: ['Saturn', 'Neptune'] })
    expect(repo.listCards(deck.id)).toHaveLength(0)
  })
})

describe('unclear-question error code', () => {
  it('reaches the renderer with a stable code and a recoverable reason', async () => {
    const llm = scripted([JSON.stringify({ unclear: 'It is not clear what "it" refers to.' })])
    const handlers = buildHandlers({ repo: memoryRepo(), llm: () => llm } as unknown as AppContext, () => undefined)
    const err = toIpcError(await handlers['mcq:generateOptions']({ question: 'What is it?', wrong: [], slots: 3 }).catch((e) => e))
    expect(err).toEqual({
      __ipcError: true,
      code: MCQ_UNCLEAR_CODE,
      message: 'This question is too unclear to suggest options: It is not clear what "it" refers to.'
    })
    expect(mcqUnclearReason(err)).toBe('It is not clear what "it" refers to.')
  })

  it('is absent on other generation failures', async () => {
    const blank = toIpcError(await generateMcqOptions(scripted([]), { question: ' ', wrong: [], slots: 2 }).catch((e) => e))
    const invalid = toIpcError(await generateMcqOptions(scripted(['{}', '{}']), planets).catch((e) => e))
    for (const e of [blank, invalid]) {
      expect(e.code).toBeUndefined()
      expect(mcqUnclearReason(e)).toBeNull()
    }
    expect(mcqUnclearReason(new Error(mcqUnclearMessage('x')))).toBeNull()
    expect(mcqUnclearReason({ code: MCQ_UNCLEAR_CODE, message: mcqUnclearMessage('Which war?') })).toBe('Which war?')
  })
})

