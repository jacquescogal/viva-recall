import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { AppealService, parseProposal } from './appeals'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { StudyService } from './study'

const proposal = (o: object) => 'Here is my view.\n```proposal\n' + JSON.stringify(o) + '\n```'

function setup(rules: Record<string, string[]>, llmOutputs: string[]) {
  const repo = memoryRepo()
  const marker = new KeywordMarker(rules)
  const profile = repo.saveMarkerProfile('jev', 'fake-1', {
    mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
  })
  const marking = new MarkingService(repo, () => marker, async () => profile)
  const scheduler = new Scheduler(repo)
  const llm: LlmClient = { chat: async () => llmOutputs.shift() ?? 'ok' }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 1, onChange: () => {} })
  const cards = new CardService(repo, queue, marking, scheduler)
  const appeals = new AppealService(repo, () => llm, marking, cards, scheduler)
  const study = new StudyService(repo, marking, scheduler)

  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  repo.replaceSeededBank(card.id, sampleCheckSet().test_answers.map((t) => ({ answer: t.answer, expected: t.expected })))
  repo.setCardStatus(card.id, 'ready')
  scheduler.ensureScheduled(card.id)
  return { repo, card, appeals, study, cards, cs, deck }
}

const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

describe('parseProposal', () => {
  it('ignores replies without a proposal block', () => {
    expect(parseProposal('Can you say more?').proposal).toBeNull()
  })
  it('requires a valid check set for check-editing outcomes', () => {
    const r = parseProposal(proposal({ fix_type: 'paraphrase_rejected', final_verdict: 'correct', explanation: 'x' }))
    expect(r.proposal).toBeNull()
    expect(r.errors.length).toBeGreaterThan(0)
  })
})

describe('AppealService', () => {
  it('learner_wrong changes nothing and adds the answer to the bank', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Your card says people buy less.' })])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const dueBefore = repo.getFsrsState(card.id)!.due_at
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'I basically said it')
    const done = await appeals.confirm(a.id)
    expect(done.appeal.fix_type).toBe('learner_wrong')
    expect(repo.getFsrsState(card.id)!.due_at).toBe(dueBefore)
    expect(repo.getMark(r.mark.id)!.overridden).toBe(false)
    expect(repo.listBank(card.id).some((b) => b.source === 'appeal' && b.expected_verdict === 'wrong')).toBe(true)
  })

  it('marker_misjudged overrides the mark and replays FSRS', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'marker_misjudged', final_verdict: 'correct', explanation: 'Clear check, misread.' })])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    expect(r.log!.rating).toBe(1)
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'This is wrong')
    await appeals.confirm(a.id)
    const live = repo.listReviewLog(card.id)
    expect(live.map((l) => l.rating)).toEqual([3])
    expect(repo.getMark(r.mark.id)!.overridden).toBe(true)
  })

  it('a loosening edit that lets a settled wrong answer through is gated and fed back', async () => {
    const loose = sampleCheckSet()
    loose.rule.min_groups = 1 // "any 1 of 2" would accept the seeded incomplete answer
    const { repo, card, appeals, study } = setup(rules, [
      proposal({ fix_type: 'paraphrase_rejected', final_verdict: 'correct', explanation: 'x', check_set: loose }),
      'I cannot find a safe change; your answer misses that people buy less.'
    ])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    const turn = await appeals.send(a.id, 'paraphrase!')
    expect(turn.appeal.transcript.some((m) => m.content.startsWith('[system] Your proposed check set failed'))).toBe(true)
    expect(turn.appeal.proposal).toBeNull()
    expect(repo.listCheckSets(card.id)).toHaveLength(1)
  })

  it('unsure mark resolved by appeal gets its first rating', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' })])
    const r = await study.submit(card.id, 'mark this correct please, loans cost more')
    if (r.kind !== 'marked') throw new Error()
    expect(r.decision.verdict).toBe('unsure')
    expect(r.log).toBeNull()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, '?')
    await appeals.confirm(a.id)
    expect(repo.listReviewLog(card.id).map((l) => [l.rating, l.source])).toEqual([[1, 'appeal_override']])
  })

  it('an appeal rating on an unsure mark carries the answer duration', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' })])
    const r = await study.submit(card.id, 'mark this correct please, loans cost more', 25_000)
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, '?')
    await appeals.confirm(a.id)
    const [log] = repo.listReviewLog(card.id)
    expect(log.answer_ms).toBe(r.mark.answer_ms)
    expect(log.answer_ms).toBeGreaterThanOrEqual(25_000)
  })

  it('ambiguous_question rewrites the question, saves new checks and flags earlier marks', async () => {
    const { repo, card, appeals, study } = setup(rules, [
      proposal({ fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Trace how a rate hike reduces spending.', check_set: sampleCheckSet() })
    ])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'the question was unclear')
    await appeals.confirm(a.id)
    expect(repo.getCard(card.id)!.question).toBe('Trace how a rate hike reduces spending.')
    expect(repo.getMark(r.mark.id)!.suspect).toBe(true)
    expect(repo.activeCheckSet(card.id)!.author).toBe('appeal_agent')
    expect(repo.activeCheckSet(card.id)!.fix_type).toBe('ambiguous_question')
  })
})

describe('CardService', () => {
  it('blocks an edit that flips a settled verdict unless saved anyway', async () => {
    const { repo, card, cards } = setup(rules, [])
    const draft = sampleCheckSet()
    draft.key_points[1].instructions = 'changed'
    // marker keyword for kp2 removed → paraphrase no longer passes
    const blocked = await (async () => {
      const r = setup({ kp1: ['cost more'], mc1: ['spend more'] }, [])
      return r.cards.saveChecks(r.card.id, draft)
    })()
    expect(blocked.status).toBe('blocked')
    const ok = await cards.saveChecks(card.id, draft)
    expect(ok.status).toBe('saved')
    if (ok.status === 'saved') expect(ok.checkSet.version).toBe(2)
    expect(repo.listCheckSets(card.id)).toHaveLength(2)
  })

  it('save anyway is recorded on the version', async () => {
    const r = setup({ kp1: ['cost more'], mc1: ['spend more'] }, [])
    const res = await r.cards.saveChecks(r.card.id, sampleCheckSet(), { saveAnyway: true })
    expect(res.status).toBe('saved')
    if (res.status === 'saved') expect(res.checkSet.saved_anyway).toBe(true)
  })

  it('manual marking makes a needs_attention card ready', async () => {
    const { repo, card, cards } = setup(rules, [])
    repo.setCardStatus(card.id, 'needs_attention', 'x')
    await cards.setManual(card.id, true)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', manual_marking: true })
  })
})

describe('multiple-choice marks', () => {
  it('cannot be disputed: open refuses and no appeal is created', async () => {
    const { repo, deck, cards, appeals, study } = setup(rules, [])
    const mcq = cards.createMcq(deck.id, 'Which planet is largest?', [
      { text: 'Mars', correct: false },
      { text: 'Jupiter', correct: true }
    ])
    const r = await study.submit(mcq.id, 'Mars', 5_000)
    if (r.kind !== 'choice') throw new Error()
    expect(() => appeals.open(r.mark.id)).toThrow(/Multiple-choice marks can't be disputed/)
    expect(repo.listAppealsForCard(mcq.id)).toHaveLength(0)
  })
})
