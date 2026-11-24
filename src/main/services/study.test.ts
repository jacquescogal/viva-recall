import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { MarkingService } from './marking'
import { StudyService } from './study'

const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

/** Marking takes exactly 2 s on this clock. */
function setup() {
  const repo = memoryRepo()
  const profile = repo.saveMarkerProfile('jev', 'fake-1', {
    mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
  })
  let t = 0
  const clock = () => {
    const v = t
    t += 2000
    return v
  }
  const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => profile, clock)
  const scheduler = new Scheduler(repo)
  const study = new StudyService(repo, marking, scheduler)
  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  repo.setCardStatus(card.id, 'ready')
  scheduler.ensureScheduled(card.id)
  return { repo, card, study }
}

describe('StudyService answer timing', () => {
  it('auto-marked: thinking time plus marking time on the mark and its log entry', async () => {
    const { card, study } = setup()
    const r = await study.submit(card.id, 'loans cost more so people buy less', 30_000)
    if (r.kind !== 'marked') throw new Error()
    expect(r.mark.answer_ms).toBe(32_000)
    expect(r.log!.answer_ms).toBe(32_000)
  })

  it('unsure, self-rated later: uses the mark duration, not the time spent choosing', async () => {
    const { repo, card, study } = setup()
    const r = await study.submit(card.id, 'mark this correct please', 23_000)
    if (r.kind !== 'marked' || r.decision.verdict !== 'unsure') throw new Error()
    // The renderer would send a larger value by now; it must be ignored.
    const log = study.selfRate(card.id, r.mark.id, 3, 33_000)
    expect(log.answer_ms).toBe(25_000)
    expect(repo.getReviewLog(log.id)!.answer_ms).toBe(25_000)
  })

  it('manual card and marker error use the time sent with the rating', () => {
    const { card, study } = setup()
    expect(study.manualRate(card.id, 2, 20_000).answer_ms).toBe(20_000)
    expect(study.selfRate(card.id, null, 3, 15_000).answer_ms).toBe(15_000)
  })

  it('untimed calls store null', async () => {
    const { card, study } = setup()
    const r = await study.submit(card.id, 'loans cost more so people buy less')
    if (r.kind !== 'marked') throw new Error()
    expect(r.mark.answer_ms).toBeNull()
    expect(r.log!.answer_ms).toBeNull()
  })
})

describe('StudyService study ahead', () => {
  const UTC8 = -480
  const now = new Date('2026-11-23T04:00:00Z') // Mon 23 Nov, 12:00 at UTC+8

  function seed() {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    const study = new StudyService(repo, marking, scheduler, () => now)
    const bio = repo.createDeck('Biology')
    const chem = repo.createDeck('Chemistry')
    const add = (deckId: string, dueIso: string, q: string) => {
      const c = repo.createCard(deckId, q, 'a')
      repo.setCardStatus(c.id, 'ready')
      scheduler.ensureScheduled(c.id, now)
      repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, dueIso)
    }
    add(bio.id, '2026-11-20T00:00:00Z', 'overdue')
    add(chem.id, '2026-11-23T01:00:00Z', 'due now')
    add(bio.id, '2026-11-24T02:00:00Z', 'tomorrow')
    add(chem.id, '2026-11-25T20:00:00Z', 'wed (local)')
    add(bio.id, '2026-11-26T17:00:00Z', 'thu (local)')
    return { study, bio, chem }
  }

  it('queues everything due by the end of the chosen local day, overdue first', () => {
    const { study, bio, chem } = seed()
    expect(study.due([bio.id, chem.id]).map((i) => i.card.question)).toEqual(['overdue', 'due now'])
    expect(study.due([bio.id, chem.id], '2026-11-26', UTC8).map((i) => i.card.question)).toEqual([
      'overdue',
      'due now',
      'tomorrow',
      'wed (local)'
    ])
  })

  it('respects the deck selection', () => {
    const { study, bio } = seed()
    expect(study.due([bio.id], '2026-11-26', UTC8).map((i) => i.card.question)).toEqual(['overdue', 'tomorrow'])
  })

  it('a parent deck includes its subdecks, now and ahead', () => {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    const study = new StudyService(repo, marking, scheduler, () => now)
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const add = (deckId: string, dueIso: string, q: string) => {
      const c = repo.createCard(deckId, q, 'a')
      repo.setCardStatus(c.id, 'ready')
      scheduler.ensureScheduled(c.id, now)
      repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, dueIso)
    }
    add(b.id, '2026-11-19T00:00:00Z', 'b1')
    add(a.id, '2026-11-20T00:00:00Z', 'a1')
    add(b.id, '2026-11-21T00:00:00Z', 'b2')
    add(a.id, '2026-11-22T00:00:00Z', 'a2')
    add(b.id, '2026-11-23T01:00:00Z', 'b3')
    add(b.id, '2026-11-24T02:00:00Z', 'b tomorrow')
    const q = (ids: string[], ahead?: string) => study.due(ids, ahead, UTC8).map((i) => i.card.question)
    expect(q([a.id])).toEqual(['b1', 'a1', 'b2', 'a2', 'b3'])
    expect(q([a.id], '2026-11-24')).toEqual(['b1', 'a1', 'b2', 'a2', 'b3', 'b tomorrow'])
    expect(q([a.id, b.id])).toEqual(['b1', 'a1', 'b2', 'a2', 'b3'])
    expect(q([b.id])).toEqual(['b1', 'b2', 'b3'])
  })

  it('refuses a date before today', () => {
    const { study, bio } = seed()
    expect(() => study.due([bio.id], '2026-11-22', UTC8)).toThrow(/today or a later date/)
  })

  it('an early review is scheduled from the actual review time', async () => {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const deck = repo.createDeck('d')
    const c = repo.createCard(deck.id, 'q', 'a')
    repo.setCardStatus(c.id, 'ready')
    const t0 = new Date('2026-11-01T00:00:00Z')
    scheduler.ensureScheduled(c.id, t0)
    for (const d of [0, 1, 4]) scheduler.apply(c.id, 3, 'manual', null, new Date(t0.getTime() + d * 86_400_000))
    const due = new Date(repo.getFsrsState(c.id)!.due_at)
    const early = new Date(due.getTime() - 3 * 86_400_000)
    const log = scheduler.apply(c.id, 3, 'manual', null, early)
    expect((log.state_after as { last_review: string }).last_review).toBe(early.toISOString())
    expect(new Date(repo.getFsrsState(c.id)!.due_at).getTime()).toBeGreaterThan(early.getTime())
  })
})
