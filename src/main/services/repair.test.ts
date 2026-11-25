import { describe, expect, it } from 'vitest'
import { CHANNELS } from '@shared/ipc'
import type { CheckSet } from '@shared/checkSet'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { QUESTION_REWORK_KICKOFF, REPAIR_KICKOFF } from '../prompts/repair'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { parseOptions, parseRewriteOptions, RepairService, reworkQuestionTurn } from './repair'
import type { AppContext } from '../context'
import { buildHandlers } from '../ipc'

const block = (options: object[]) => 'Here is the problem.\n```options\n' + JSON.stringify({ options }) + '\n```'
const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

function setup(llmOutputs: string[], markerRules: Record<string, string[]> = rules) {
  const repo = memoryRepo()
  const marker = new KeywordMarker(markerRules)
  const marking = new MarkingService(repo, () => marker, async () => undefined)
  const scheduler = new Scheduler(repo)
  const calls: { system: string; messages: { role: string; content: string }[] }[] = []
  const llm: LlmClient = {
    chat: async (messages, o) => {
      calls.push({ system: o.system, messages: [...messages] })
      return llmOutputs.shift() ?? 'ok'
    }
  }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 1, onChange: () => {} })
  const cards = new CardService(repo, queue, marking, scheduler)
  const repair = new RepairService(repo, () => llm, cards, queue, marking)
  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  repo.replaceSeededBank(card.id, sampleCheckSet().test_answers.map((t) => ({ answer: t.answer, expected: t.expected })))
  repo.setCardStatus(card.id, 'needs_attention', 'An incomplete answer left the marker unsure (marker unsure on mc1)')
  return { repo, card, repair, calls }
}

describe('parseOptions', () => {
  it('keeps valid options and reports invalid ones', () => {
    const r = parseOptions(
      block([
        { label: 'Manual', explanation: 'x', action: 'manual_marking' },
        { label: 'Fix', explanation: 'x', action: 'correct_answer' }, // missing new_answer
        { label: 'Checks', explanation: 'x', action: 'edit_checks', check_set: { key_points: [] } }
      ]),
      true
    )
    expect(r.options!.map((o) => o.action)).toEqual(['manual_marking'])
    expect(r.errors).toHaveLength(2)
  })

  it('rejects check-based options when the card has no check set', () => {
    const r = parseOptions(block([{ label: 'Keep', explanation: 'x', action: 'keep_answer' }]), false)
    expect(r.options).toBeNull()
  })
})

describe('RepairService', () => {
  it('opens with the assistant speaking first, with the card and failure in context', async () => {
    const { repo, card, repair, calls } = setup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const cs = repo.activeCheckSet(card.id)!
    repo.setMarkability(cs.id, false, {
      passed: false,
      entries: [
        {
          entry: { answer: 'loans cost more', expected: 'wrong', source: 'seeded' },
          decision: { verdict: 'unsure', subtype: 'unsure_checks', reason: 'marker unsure on mc1', bands: {}, missing: [] },
          results: { mc1: { p: 0.5, band: 'unsure' } },
          agrees: false
        }
      ]
    })
    const s = await repair.open(card.id)
    expect(s.transcript[0].content).toBe(REPAIR_KICKOFF)
    expect(s.transcript[1].role).toBe('assistant')
    expect(s.options).toHaveLength(1)
    expect(calls[0].system).toContain('Why it is flagged: An incomplete answer left the marker unsure')
    expect(calls[0].system).toContain('mc1=0.50(unsure)')
    expect(calls[0].system).toContain('← FAILED')
  })

  it('reopening returns the same session', async () => {
    const { card, repair } = setup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const a = await repair.open(card.id)
    const b = await repair.open(card.id)
    expect(b.id).toBe(a.id)
  })

  it('asks the agent to correct invalid options', async () => {
    const { card, repair, calls } = setup([
      block([{ label: 'Fix', explanation: 'x', action: 'correct_answer' }]),
      block([{ label: 'Fix', explanation: 'x', action: 'correct_answer', new_answer: 'Corrected.' }])
    ])
    const s = await repair.open(card.id)
    expect(calls).toHaveLength(2)
    expect(s.options![0].new_answer).toBe('Corrected.')
  })

  it('manual_marking resolves the card', async () => {
    const { repo, card, repair } = setup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('applied')
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', manual_marking: true })
    expect(repo.getRepairSession(s.id)!.applied_action).toBe('manual_marking')
  })

  it('correct_answer updates the answer and queues regeneration', async () => {
    const { repo, card, repair } = setup([block([{ label: 'Fix', explanation: 'x', action: 'correct_answer', new_answer: 'Loans cost more, so people buy less.' }])])
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(repo.getCard(card.id)!.answer).toBe('Loans cost more, so people buy less.')
    expect(['queued', 'generating']).toContain(repo.getCard(card.id)!.status)
  })

  it('edit_checks replaces a bad test answer, retests and makes the card ready', async () => {
    const better: CheckSet = { ...sampleCheckSet() }
    better.test_answers = better.test_answers.map((t) => (t.category === 'incomplete' ? { ...t, answer: 'borrowing will cost more' } : t))
    const { repo, card, repair } = setup([block([{ label: 'Replace the confusing test answer', explanation: 'x', action: 'edit_checks', check_set: better }])])
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('applied')
    const active = repo.activeCheckSet(card.id)!
    expect(active).toMatchObject({ version: 2, author: 'user', fix_type: 'repair:edit_checks', markability_passed: true })
    expect(repo.listBank(card.id).filter((b) => b.source === 'seeded').map((b) => b.answer)).toContain('borrowing will cost more')
    expect(active.markability!.entries).toHaveLength(3)
    expect(repo.getCard(card.id)!.status).toBe('ready')
  })

  it('edit_checks is blocked when it flips one of the learner’s own settled answers', async () => {
    const loose: CheckSet = { ...sampleCheckSet(), rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }], min_groups: 1 } }
    const { repo, card, repair } = setup([block([{ label: 'Loosen', explanation: 'x', action: 'edit_checks', check_set: loose }])])
    repo.addBankEntry(card.id, 'loans cost more', 'wrong', 'user')
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('blocked')
    expect(repo.activeCheckSet(card.id)!.version).toBe(1)
    const forced = await repair.apply(s.id, 0, { applyAnyway: true })
    expect(forced.status).toBe('applied')
    expect(repo.activeCheckSet(card.id)!.saved_anyway).toBe(true)
  })

  it('keep_answer clears accuracy warnings and retests', async () => {
    const { repo, card, repair } = setup([block([{ label: 'Keep my answer', explanation: 'x', action: 'keep_answer' }])])
    const flagged = repo.insertCheckSet({
      card_id: card.id,
      parent_id: null,
      author: 'generator',
      json: { ...sampleCheckSet(), accuracy_warnings: ['This looks wrong.'] }
    })
    repo.setActiveCheckSet(card.id, flagged.id)
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(repo.activeCheckSet(card.id)!.json.accuracy_warnings).toEqual([])
    expect(repo.getCard(card.id)!.status).toBe('ready')
  })
})

describe('question rework chat', () => {
  const draft = { question: 'When did it end?', answer: null, wrong: ['1918'], reason: 'It is not clear which war the question means.' }
  const rewrite = { label: 'Name the war', explanation: 'Says which war.', action: 'rewrite_question', new_question: 'When did the Cold War end?' }

  const scripted = (outputs: string[]) => {
    const calls: { system: string; messages: { role: string; content: string }[] }[] = []
    const llm: LlmClient = {
      chat: async (messages, o) => {
        calls.push({ system: o.system, messages: [...messages] })
        return outputs.shift() ?? 'ok'
      }
    }
    return { llm, calls }
  }

  it('keeps only rewrite_question options and drops new_answer', () => {
    const r = parseRewriteOptions(block([{ ...rewrite, new_answer: '1991' }, { label: 'Manual', explanation: 'x', action: 'manual_marking' }]))
    expect(r.options).toEqual([{ label: 'Name the war', explanation: 'Says which war.', action: 'rewrite_question', new_question: 'When did the Cold War end?' }])
    expect(r.errors).toEqual(['"Manual": only rewrite_question options can be offered here, not manual_marking'])
  })

  it('starts without a user message, with the question, options and reason as context', async () => {
    const { llm, calls } = scripted([block([rewrite])])
    const turn = await reworkQuestionTurn(llm, draft, [])
    expect(calls).toHaveLength(1)
    expect(calls[0].messages).toEqual([{ role: 'user', content: QUESTION_REWORK_KICKOFF }])
    expect(calls[0].system).toContain('<question>When did it end?</question>')
    expect(calls[0].system).toContain('<option>1918</option>')
    expect(calls[0].system).toContain('It is not clear which war the question means.')
    expect(calls[0].system).toContain('Answer: (not written yet)')
    expect(turn.transcript.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(turn.options?.[0].new_question).toBe('When did the Cold War end?')
  })

  it('sends the whole conversation on a follow-up', async () => {
    const { llm, calls } = scripted([block([rewrite])])
    const prior = [
      { role: 'user' as const, content: QUESTION_REWORK_KICKOFF },
      { role: 'assistant' as const, content: 'Which war do you mean?' },
      { role: 'user' as const, content: "it's about the Cold War" }
    ]
    const turn = await reworkQuestionTurn(llm, draft, prior)
    expect(calls[0].messages).toEqual(prior)
    expect(turn.transcript).toHaveLength(4)
    expect(turn.options).toHaveLength(1)
  })

  it('asks the assistant to correct non-rewrite options, at most twice', async () => {
    const bad = block([{ label: 'Manual', explanation: 'x', action: 'manual_marking' }])
    const fixed = scripted([block([rewrite, { label: 'Manual', explanation: 'x', action: 'manual_marking' }]), block([rewrite])])
    const t1 = await reworkQuestionTurn(fixed.llm, draft, [])
    expect(fixed.calls).toHaveLength(2)
    expect(fixed.calls[1].messages.at(-1)!.content).toMatch(/only rewrite_question options/)
    expect(t1.options).toHaveLength(1)

    const stuck = scripted([bad, bad, bad, bad])
    const t2 = await reworkQuestionTurn(stuck.llm, draft, [])
    expect(stuck.calls).toHaveLength(3)
    expect(t2.options).toBeNull()
    expect(t2.transcript.at(-1)!.role).toBe('assistant')
  })

  it('bounds the IPC payload and refuses a blank question', () => {
    const ch = CHANNELS['repair:reworkQuestion']
    expect(ch.safeParse([draft, []]).success).toBe(true)
    expect(ch.safeParse([{ ...draft, question: '  ' }, []]).success).toBe(false)
    expect(ch.safeParse([draft, Array.from({ length: 41 }, () => ({ role: 'user', content: 'x' }))]).success).toBe(false)
  })

  it('refuses a transcript that does not end with the user', async () => {
    const { llm } = scripted([])
    await expect(reworkQuestionTurn(llm, draft, [{ role: 'assistant', content: 'hi' }])).rejects.toThrow()
  })

  it('runs on the appeal agent over IPC and stores nothing', async () => {
    const repo = memoryRepo()
    const deck = repo.createDeck('History')
    const appeal = scripted([block([rewrite])])
    const generator = scripted([])
    const ctx = { repo, llm: (agent: string) => (agent === 'appeal' ? appeal.llm : generator.llm) } as unknown as AppContext
    const turn = await buildHandlers(ctx, () => undefined)['repair:reworkQuestion'](draft, [])
    expect(turn.options?.[0].new_question).toBe('When did the Cold War end?')
    expect(appeal.calls).toHaveLength(1)
    expect(generator.calls).toHaveLength(0)
    expect(repo.listCards(deck.id)).toHaveLength(0)
  })
})

