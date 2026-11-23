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
