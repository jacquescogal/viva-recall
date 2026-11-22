import { describe, expect, it } from 'vitest'
import type { CheckSet } from '@shared/checkSet'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { REPAIR_KICKOFF } from '../prompts/repair'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { parseOptions, RepairService } from './repair'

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
