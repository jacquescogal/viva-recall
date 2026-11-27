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

describe('sibling burying', () => {
  /** A reverse note in Bio with two ready free-text cards, each scheduled and due at the given time. */
  function pair(s: ReturnType<typeof setup>, due0 = '2026-11-23T06:00:00.000Z', due1 = due0) {
    const note = s.repo.createNote('reverse', { front: 'F', back: 'B' })
    return [due0, due1].map((due, ord) => {
      const c = s.repo.createCard(s.deck.id, ord ? 'B' : 'F', ord ? 'F' : 'B', { status: 'ready', note: { id: note.id, ord } })
      s.scheduler.ensureScheduled(c.id, T15)
      s.repo.setFsrsState(c.id, s.repo.getFsrsState(c.id)!.state, due)
      return c
    })
  }

  it('today’s queue holds one card of a pair, using one new-card slot and holding nothing back', () => {
    const s = setup({ newPerDay: 1, reviewsPerDay: 300 })
    const [a] = pair(s)
    expect(s.queued()).toEqual([a.id])
    const st = s.stats.stats([], UTC8)
    expect(st.toStudy).toBe(1)
    expect(st.heldBack).toEqual({ new: 0, review: 0 })
    expect(s.stats.forecast([], '2026-11', UTC8).todayHeldBack).toEqual({ new: 0, review: 0 })
  })

  it('keeps the earliest-due card of a note, the lower ord on a tie; standalone cards are all kept', () => {
    const s = setup()
    const [, b] = pair(s, '2026-11-23T06:00:00.000Z', '2026-11-23T05:00:00.000Z')
    const [c] = pair(s)
    const lone = s.add()
    expect(s.queued().sort()).toEqual([b.id, c.id, lone.id].sort())
  })

  it('today’s queue prefers a note’s due review over its new card, so the new-card limit cannot hide the review', () => {
    const s = setup({ newPerDay: 0, reviewsPerDay: 300 })
    const [, b] = pair(s, '2026-11-23T05:00:00.000Z', '2026-11-23T06:00:00.000Z')
    const st = s.repo.getFsrsState(b.id)!
    s.repo.setFsrsState(b.id, { ...(st.state as object), state: 2 } as typeof st.state, '2026-11-23T06:00:00.000Z')
    expect(s.queued()).toEqual([b.id])
    expect(s.stats.stats([], UTC8).heldBack).toEqual({ new: 0, review: 0 })
  })

  it('study-ahead and limits-ignored queues also hold one card per note', () => {
    const s = setup({ newPerDay: 0, reviewsPerDay: 0 })
    const [a] = pair(s, '2026-11-25T01:00:00.000Z', '2026-11-25T02:00:00.000Z')
    const [c] = pair(s)
    expect(s.study.due([], '2026-11-25', UTC8).map((i) => i.card.id)).toEqual([c.id, a.id])
    expect(s.study.due([], undefined, UTC8, { ignoreLimits: true }).map((i) => i.card.id)).toEqual([c.id])
  })

  it('rating one card buries its due sibling until the next local day start; it stops counting as due', () => {
    const s = setup()
    const [a, b] = pair(s)
    expect(s.stats.stats([], UTC8).due).toBe(2)
    const r = s.study.manualRate(a.id, 3, 1000, UTC8)
    expect(r.buriedSiblings).toEqual([b.id])
    expect(s.repo.getCard(b.id)!.buried_until).toBe(NEXT_MIDNIGHT)
    expect(s.stats.stats([], UTC8).due).toBe(0)
    expect(s.queued()).toEqual([])
    s.setNow(new Date(NEXT_MIDNIGHT))
    expect(s.queued()).toContain(b.id)
  })

  it('leaves a sibling due next week, and a suspended sibling, alone', () => {
    const s = setup()
    const [a, later] = pair(s, '2026-11-23T06:00:00.000Z', '2026-11-30T06:00:00.000Z')
    expect(s.study.manualRate(a.id, 3, 1000, UTC8).buriedSiblings).toEqual([])
    expect(s.repo.getCard(later.id)!.buried_until).toBeNull()
    const [c, d] = pair(s)
    s.cards.suspend([d.id], true)
    expect(s.study.selfRate(c.id, null, 3, 1000, UTC8).buriedSiblings).toEqual([])
    expect(s.repo.getCard(d.id)).toMatchObject({ suspended: 'user', buried_until: null })
  })

  it('a standalone card buries nothing', () => {
    const s = setup()
    const a = s.add()
    expect(s.study.manualRate(a.id, 3, 1000, UTC8).buriedSiblings).toEqual([])
  })

  it('undo unburies the sibling the rating buried; a sibling buried by hand since stays buried', () => {
    const s = setup()
    const [a, b] = pair(s)
    const r = s.study.manualRate(a.id, 3, 1000, UTC8)
    s.study.undo(r.id)
    expect(s.repo.getCard(b.id)!.buried_until).toBeNull()
    expect(s.repo.cardsBuriedBy(r.id)).toEqual([])
    expect(s.queued()).toHaveLength(1)

    const again = s.study.manualRate(a.id, 3, 1000, UTC8)
    s.cards.bury([b.id], UTC8)
    s.study.undo(again.id)
    expect(s.repo.getCard(b.id)!.buried_until).toBe(NEXT_MIDNIGHT)
  })

  it('a rating does not take over a sibling buried by hand, so undo leaves it buried', () => {
    const s = setup()
    const [a, b] = pair(s)
    s.cards.bury([b.id], UTC8)
    const r = s.study.manualRate(a.id, 3, 1000, UTC8)
    expect(r.buriedSiblings).toEqual([])
    s.study.undo(r.id)
    expect(s.repo.getCard(b.id)!.buried_until).toBe(NEXT_MIDNIGHT)
  })

  it('a manual unbury clears the record, so undo does not touch the card again', () => {
    const s = setup()
    const [a, b] = pair(s)
    const r = s.study.manualRate(a.id, 3, 1000, UTC8)
    s.cards.unbury([b.id])
    expect(s.repo.cardsBuriedBy(r.id)).toEqual([])
  })

  it('the Easy upgrade buries nothing more, and undoing it unburies the sibling', () => {
    const s = setup()
    const [a, b] = pair(s)
    const r = s.study.manualRate(a.id, 3, 1000, UTC8)
    const easy = s.study.upgradeEasy(r.id)
    expect(s.repo.cardsBuriedBy(easy.id)).toEqual([b.id])
    s.study.undo(easy.id)
    expect(s.repo.getCard(b.id)!.buried_until).toBeNull()
  })

  it('without a tz, burying uses the next UTC day start', () => {
    const s = setup()
    const [a, b] = pair(s)
    expect(s.study.manualRate(a.id, 3, 1000).buriedSiblings).toEqual([b.id])
    expect(s.repo.getCard(b.id)!.buried_until).toBe('2026-11-24T00:00:00.000Z')
  })
})
