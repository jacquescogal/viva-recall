import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { ExamService } from './exam'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { StudyService } from './study'
import { StudyStatsService } from './studyStats'

const UTC8 = -480
/** Mon 23 Nov 2026, 15:00 at UTC+8. */
const T15 = new Date('2026-11-23T07:00:00Z')
/** 00:00 on Tue 24 Nov at UTC+8. */
const NEXT_MIDNIGHT = '2026-11-23T16:00:00.000Z'

function setup(limits = { newPerDay: 300, reviewsPerDay: 300 }) {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marking = new MarkingService(repo, () => new KeywordMarker({ kp1: ['x'] }), async () => undefined)
  const client: LlmClient = { chat: async () => JSON.stringify(sampleCheckSet()) }
  const changes: (string | null)[] = []
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => 1, onChange: () => {} })
  queue.stop()
  let now = T15
  const clock = () => now
  const cards = new CardService(repo, queue, marking, scheduler, (id) => changes.push(id), clock)
  const study = new StudyService(repo, marking, scheduler, clock, Math.random, () => limits)
  const stats = new StudyStatsService(repo, clock, () => limits)
  const deck = repo.createDeck('Bio')
  /** A ready multiple-choice card due at `dueIso` (an hour before 15:00 by default). */
  const add = (dueIso = '2026-11-23T06:00:00.000Z', deckId = deck.id) => {
    const c = repo.createMcqCard(deckId, 'Q?', { options: ['A', 'B'], correct: 0 })
    scheduler.ensureScheduled(c.id, T15)
    repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, dueIso)
    return c
  }
  const queued = () => study.due([], undefined, UTC8).map((i) => i.card.id)
  const setNow = (d: Date) => (now = d)
  return { repo, scheduler, cards, study, stats, deck, add, queued, setNow, changes }
}

describe('suspending cards', () => {
  it('a suspended due card is not queued or counted; unsuspended, it is queued again with its schedule', () => {
    const { repo, cards, stats, deck, add, queued, changes } = setup()
    const a = add()
    const b = add()
    const dueBefore = repo.getFsrsState(a.id)!.due_at
    cards.suspend([a.id], true)
    expect(changes).toContain(null)
    expect(repo.getCard(a.id)).toMatchObject({ suspended: 'user' })
    expect(queued()).toEqual([b.id])
    expect(stats.stats([], UTC8)).toMatchObject({ due: 1, toStudy: 1 })
    expect(repo.deckStats(T15.toISOString())[deck.id]).toEqual({ cards: 2, due: 1 })

    cards.suspend([a.id], false)
    expect(repo.getCard(a.id)!.suspended).toBeNull()
    expect(repo.getFsrsState(a.id)!.due_at).toBe(dueBefore)
    expect(queued().sort()).toEqual([a.id, b.id].sort())
    expect(stats.stats([], UTC8)).toMatchObject({ due: 2, toStudy: 2 })
    expect(repo.deckStats(T15.toISOString())[deck.id].due).toBe(2)
  })

  it('a card whose due date passed while suspended is due at once when unsuspended', () => {
    const { cards, add, queued, setNow } = setup()
    const a = add('2026-11-30T00:00:00.000Z')
    cards.suspend([a.id], true)
    setNow(new Date('2026-12-07T00:00:00Z'))
    expect(queued()).toEqual([])
    cards.suspend([a.id], false)
    expect(queued()).toEqual([a.id])
  })

  it('the learner suspending a leech-suspended card records it as theirs', () => {
    const { repo, cards, add } = setup()
    const a = add()
    repo.setSuspended([a.id], 'leech')
    expect(repo.getCard(a.id)!.suspended).toBe('leech')
    cards.suspend([a.id], true)
    expect(repo.getCard(a.id)!.suspended).toBe('user')
  })

  it('a suspended card is in no forecast day and no next-due count', () => {
    const { cards, stats, add } = setup()
    const a = add('2026-11-26T05:00:00.000Z')
    add('2026-11-26T05:00:00.000Z')
    cards.suspend([a.id], true)
    const f = stats.forecast([], '2026-11', UTC8)
    expect(f.days.reduce((n, d) => n + d.count, 0)).toBe(1)
    expect(f.days.find((d) => d.date === '2026-11-26')!.count).toBe(1)
    cards.suspend([a.id], false)
    expect(stats.forecast([], '2026-11', UTC8).days.find((d) => d.date === '2026-11-26')!.count).toBe(2)
  })

  it('daily-limit held-back counts leave suspended cards out', () => {
    const { repo, cards, stats, add, queued } = setup({ newPerDay: 2, reviewsPerDay: 300 })
    const [a, b, c] = [add(), add(), add()]
    expect(stats.stats([], UTC8).heldBack).toEqual({ new: 1, review: 0 })
    cards.suspend([a.id], true)
    expect(queued().sort()).toEqual([b.id, c.id].sort())
    expect(stats.stats([], UTC8).heldBack).toEqual({ new: 0, review: 0 })
    expect([...repo.dueCardStates(repo.studyDecks([]), T15.toISOString()).keys()].sort()).toEqual([b.id, c.id].sort())
  })

  it('refuses submitting, manual rating, self rating and the Easy upgrade, logging nothing', async () => {
    const { repo, scheduler, cards, study, add } = setup()
    const a = add()
    const good = scheduler.apply(a.id, 3, 'auto', null, T15)
    cards.suspend([a.id], true)
    await expect(study.submit(a.id, 'A', 1000)).rejects.toThrow(/suspended/)
    expect(() => study.manualRate(a.id, 3, 1000)).toThrow(/suspended/)
    expect(() => study.selfRate(a.id, null, 3, 1000)).toThrow(/suspended/)
    expect(() => study.upgradeEasy(good.id)).toThrow(/suspended/)
    expect(repo.listMarks(a.id)).toHaveLength(0)
    expect(repo.listReviewLog(a.id).map((e) => e.id)).toEqual([good.id])
  })

  it('still lets a suspended card’s latest rating be undone', () => {
    const { repo, scheduler, cards, study, add } = setup()
    const a = add()
    const good = scheduler.apply(a.id, 3, 'auto', null, T15)
    cards.suspend([a.id], true)
    study.undo(good.id)
    expect(repo.listReviewLog(a.id)).toHaveLength(0)
  })

  it('refuses the whole request when an id names no card', () => {
    const { repo, cards, add } = setup()
    const [a, b] = [add(), add()]
    expect(() => cards.suspend([a.id, 'missing', b.id], true)).toThrow(/no longer exist/)
    expect(repo.getCard(a.id)!.suspended).toBeNull()
    expect(() => cards.bury([a.id, 'missing'], UTC8)).toThrow(/no longer exist/)
    expect(repo.getCard(a.id)!.buried_until).toBeNull()
    expect(() => cards.unbury(['missing'])).toThrow(/no longer exist/)
  })
})

describe('burying cards', () => {
  it('buried at 15:00 local: not queued for the rest of the day, queued from local midnight, forecast tomorrow', () => {
    const { repo, cards, stats, deck, add, queued, setNow } = setup()
    const a = add()
    cards.bury([a.id], UTC8)
    expect(repo.getCard(a.id)!.buried_until).toBe(NEXT_MIDNIGHT)
    expect(queued()).toEqual([])
    expect(stats.stats([], UTC8)).toMatchObject({ due: 0, toStudy: 0 })
    expect(repo.deckStats(T15.toISOString())[deck.id].due).toBe(0)
    const f = stats.forecast([], '2026-11', UTC8)
    expect(f.days.find((d) => d.date === '2026-11-23')!.count).toBe(0)
    expect(f.days.find((d) => d.date === '2026-11-24')!.count).toBe(1)
    expect(stats.dueNext([], UTC8).tomorrow).toBe(1)

    setNow(new Date('2026-11-23T15:59:59.999Z')) // 23:59:59.999 local
    expect(queued()).toEqual([])
    setNow(new Date(NEXT_MIDNIGHT))
    expect(queued()).toEqual([a.id])
    expect(repo.deckStats(NEXT_MIDNIGHT)[deck.id].due).toBe(1)
  })

  it('study ahead to today leaves a card buried today out; ahead to tomorrow includes it', () => {
    const { cards, study, add } = setup()
    const a = add()
    cards.bury([a.id], UTC8)
    expect(study.due([], '2026-11-23', UTC8)).toEqual([])
    expect(study.due([], '2026-11-24', UTC8).map((i) => i.card.id)).toEqual([a.id])
  })

  it('a buried card not yet due keeps its due date; unbury makes a due card queued at once', () => {
    const { stats, cards, add, queued } = setup()
    const later = add('2026-11-26T05:00:00.000Z')
    const now = add()
    cards.bury([later.id, now.id], UTC8)
    expect(stats.forecast([], '2026-11', UTC8).days.find((d) => d.date === '2026-11-26')!.count).toBe(1)
    expect(queued()).toEqual([])
    cards.unbury([now.id])
    expect(queued()).toEqual([now.id])
  })

  it('a buried card can still be rated', () => {
    const { cards, study, add } = setup()
    const a = add()
    cards.bury([a.id], UTC8)
    expect(study.manualRate(a.id, 3, 1000).card_id).toBe(a.id)
  })
})

describe('suspension and burial in exams', () => {
  it('suspended cards are left out of exams; buried cards stay in', async () => {
    const { repo, cards, add } = setup()
    const suspended = add()
    const buried = add()
    cards.suspend([suspended.id], true)
    cards.bury([buried.id], UTC8)
    expect(repo.examCandidates(repo.studyDecks([])).map((c) => c.id)).toEqual([buried.id])
    const exams = new ExamService(repo, () => new KeywordMarker({}), async () => undefined, () => T15)
    const exam = await exams.start([], 2)
    expect(exam.questions.map((q) => q.card_id)).toEqual([buried.id])
  })
})

describe('maturity keeps suspended cards', () => {
  it('suspending a mature card leaves the mature count and its 30-day trend unchanged', () => {
    const { repo, scheduler, cards, stats, add, setNow } = setup()
    const a = add()
    add()
    // Review on each due date until the card is mature (stability of 21 days or more).
    let at = new Date('2026-09-01T00:00:00Z')
    for (let k = 0; k < 12; k++) {
      const log = scheduler.apply(a.id, 4, 'manual', null, at)
      if (((log.state_after as { stability?: number }).stability ?? 0) >= 21) break
      at = new Date(repo.getFsrsState(a.id)!.due_at)
    }
    setNow(new Date(at.getTime() + 10 * 86_400_000))
    const before = stats.stats([], UTC8).maturity
    expect(before.mature).toBe(1)
    expect(before.daily.filter((d) => d.mature === 1).length).toBeGreaterThanOrEqual(10)
    cards.suspend([a.id], true)
    expect(stats.stats([], UTC8).maturity).toEqual(before)
    cards.bury([a.id], UTC8)
    expect(stats.stats([], UTC8).maturity).toEqual(before)
  })
})

describe('ratings and burials of other cards', () => {
  /** Two ready free-text cards in Bio asking the same pair of texts both ways, each scheduled and due at `due`. */
  function pair(s: ReturnType<typeof setup>, due = '2026-11-23T06:00:00.000Z') {
    return ['F', 'B'].map((q, i) => {
      const c = s.repo.createCard(s.deck.id, q, i ? 'F' : 'B', { status: 'ready' })
      s.scheduler.ensureScheduled(c.id, T15)
      s.repo.setFsrsState(c.id, s.repo.getFsrsState(c.id)!.state, due)
      return c
    })
  }

  it('every due card is queued and counted, with nothing deferred', () => {
    const s = setup({ newPerDay: 1, reviewsPerDay: 300 })
    const [a, b] = pair(s)
    expect(s.queued()).toEqual([a.id])
    expect(s.stats.stats([], UTC8).heldBack).toEqual({ new: 1, review: 0 })
    expect(s.study.due([], undefined, UTC8, { ignoreLimits: true }).map((i) => i.card.id).sort()).toEqual([a.id, b.id].sort())
    const roomy = setup()
    pair(roomy)
    expect(roomy.stats.stats([], UTC8)).toMatchObject({ toStudy: 2, heldBack: { new: 0, review: 0 } })
  })

  it('rating a card buries no other card, and its undo and Easy upgrade leave a card buried by hand buried', () => {
    const s = setup()
    const [a, b] = pair(s)
    const r = s.study.manualRate(a.id, 3, 1000)
    expect(s.repo.getCard(b.id)!.buried_until).toBeNull()
    expect(s.queued()).toEqual([b.id])
    s.cards.bury([b.id], UTC8)
    const easy = s.study.upgradeEasy(r.id)
    s.study.undo(easy.id)
    expect(s.repo.getCard(b.id)!.buried_until).toBe(NEXT_MIDNIGHT)
    expect(s.queued()).toEqual([a.id])
  })
})
