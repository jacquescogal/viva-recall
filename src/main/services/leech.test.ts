import { DEFAULT_LEECH, isLeech, type LeechSettings } from '@shared/leech'
import { describe, expect, it } from 'vitest'
import { leechHook, pinnedLeech, withPinned } from '../domain/leech'
import { emptyState, Scheduler, step, type StoredFsrs } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { StudyService } from './study'
import { AppealService } from './appeals'

const HOUR = 60 * 60 * 1000

/** A Review-state schedule with `lapses` lapses, due a day ago. */
function reviewState(lapses: number): StoredFsrs {
  const t0 = new Date(Date.now() - 30 * 24 * HOUR)
  const learned = step(step(emptyState(t0), 3, t0), 3, new Date(t0.getTime() + HOUR))
  expect(learned.state).toBe(2)
  return { ...learned, lapses, due: new Date(Date.now() - 24 * HOUR).toISOString() }
}

function setup(over: Partial<LeechSettings> = {}) {
  const repo = memoryRepo()
  const settings: LeechSettings = { ...DEFAULT_LEECH, ...over }
  const scheduler = new Scheduler(repo, undefined, leechHook(repo, () => settings))
  const marking = new MarkingService(repo, () => new KeywordMarker({ kp1: ['x'] }), async () => undefined)
  const client: LlmClient = { chat: async () => JSON.stringify(sampleCheckSet()) }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => 1, onChange: () => {} })
  queue.stop()
  const cards = new CardService(repo, queue, marking, scheduler, () => {})
  const study = new StudyService(repo, marking, scheduler, undefined, Math.random, undefined, () => settings)
  const deck = repo.createDeck('Bio')
  /** A ready, manually marked card in Review state with `lapses` lapses, due now. */
  const add = (lapses: number) => {
    const c = repo.createCard(deck.id, 'Q?', 'A.', { status: 'ready', manualMarking: true })
    const s = reviewState(lapses)
    repo.setFsrsState(c.id, s, s.due)
    return c
  }
  const queued = () => study.due([], undefined, 0, { ignoreLimits: true }).map((i) => i.card.id)
  /** Study ahead to tomorrow (UTC): includes a card relearning in a few minutes. */
  const queuedAhead = () => study.due([], new Date(Date.now() + 24 * HOUR).toISOString().slice(0, 10), 0).map((i) => i.card.id)
  return { repo, scheduler, cards, study, settings, add, queued, queuedAhead }
}

describe('lapses on cards', () => {
  it('every card read and search hit reports the live lapses; no schedule reads 0', () => {
    const { repo, add } = setup()
    const c = add(2)
    const fresh = repo.createCard(repo.listDecks()[0].id, 'New?', 'Unscheduled.', { status: 'ready' })
    expect(repo.getCard(c.id)!.lapses).toBe(2)
    expect(repo.getCard(fresh.id)!.lapses).toBe(0)
    expect(repo.listCards().find((x) => x.id === c.id)!.lapses).toBe(2)
    expect(repo.listCards(c.deck_id).find((x) => x.id === c.id)!.lapses).toBe(2)
    expect(repo.listCards(undefined, { includeArchived: true }).find((x) => x.id === c.id)!.lapses).toBe(2)
    expect(repo.listCardsSince('2000-01-01T00:00:00Z').find((x) => x.id === c.id)!.lapses).toBe(2)
    expect(repo.dueCards([c.deck_id], new Date().toISOString()).find((x) => x.card.id === c.id)!.card.lapses).toBe(2)
    expect(repo.searchCards('Q?', { limit: 10 }).hits.find((h) => h.id === c.id)!.lapses).toBe(2)
  })

  it('leech status is derived from the current threshold and needs a ready card', () => {
    const { repo, add } = setup()
    const c = repo.getCard(add(5).id)!
    expect(isLeech(c, 8)).toBe(false)
    expect(isLeech(c, 5)).toBe(true)
    repo.setCardStatus(c.id, 'queued')
    expect(isLeech(repo.getCard(c.id)!, 5)).toBe(false)
  })
})

describe('crossing the leech threshold', () => {
  it('auto-suspend off: the result reports the crossing and the card stays in study', () => {
    const { repo, study, add, queuedAhead } = setup({ threshold: 3 })
    const c = add(2)
    const r = study.manualRate(c.id, 1)
    expect(r).toMatchObject({ becameLeech: true })
    expect(r.leechSuspended).toBeUndefined()
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 3, suspended: null })
    expect(isLeech(repo.getCard(c.id)!, 3)).toBe(true)
    expect(queuedAhead()).toContain(c.id)
  })

  it('no crossing when the card is already at the threshold, or the rating is not a lapse', () => {
    const { study, add } = setup({ threshold: 3, autoSuspend: true })
    const at = add(3)
    expect(study.manualRate(at.id, 1).becameLeech).toBeUndefined()
    const good = add(2)
    expect(study.manualRate(good.id, 3).becameLeech).toBeUndefined()
  })

  it('auto-suspend on: suspended as a leech and out of the due queue; undoing the rating unsuspends it', () => {
    const { repo, study, add, queued, queuedAhead } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    expect(queued()).toContain(c.id)
    const r = study.manualRate(c.id, 1)
    expect(r).toMatchObject({ becameLeech: true, leechSuspended: true })
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 3, suspended: 'leech' })
    expect(queuedAhead()).not.toContain(c.id)
    expect(() => study.manualRate(c.id, 3)).toThrow(/suspended/)

    study.undo(r.id)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 2, suspended: null })
    expect(queued()).toContain(c.id)
  })

  it('a submitted answer reports the crossing too', async () => {
    const { repo, study, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    const mcq = repo.createMcqCard(c.deck_id, 'Pick', { options: ['A', 'B'], correct: 0 })
    repo.setFsrsState(mcq.id, reviewState(2), reviewState(2).due)
    const r = await study.submit(mcq.id, 'B')
    expect(r).toMatchObject({ kind: 'choice', verdict: 'wrong', becameLeech: true, leechSuspended: true })
  })

  it('a learner suspension is kept when the crossing rating is undone', () => {
    const { repo, study, cards, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    const r = study.manualRate(c.id, 1)
    cards.suspend([c.id], true)
    study.undo(r.id)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 2, suspended: 'user' })
  })

  it('auto-suspend never replaces a learner suspension at a crossing (appeal replay)', () => {
    const { repo, scheduler, cards, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    const log = scheduler.apply(c.id, 3, 'auto', null)
    cards.suspend([c.id], true)
    scheduler.override(log.id, 1)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 3, suspended: 'user' })
  })
})

describe('appeal corrections', () => {
  it('a replay that crosses the threshold suspends the card as a leech', () => {
    const { repo, scheduler, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    const log = scheduler.apply(c.id, 3, 'auto', null)
    expect(repo.getCard(c.id)!.suspended).toBeNull()
    scheduler.override(log.id, 1)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 3, suspended: 'leech' })
  })

  it('a replay that lowers the lapses below the threshold lifts a leech suspension', () => {
    const { repo, scheduler, study, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    const r = study.manualRate(c.id, 1)
    expect(repo.getCard(c.id)!.suspended).toBe('leech')
    scheduler.override(r.id, 3)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 2, suspended: null })
  })

  it('a replay that leaves the lapses unchanged keeps a leech suspension', () => {
    const { repo, scheduler, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(3)
    const log = scheduler.apply(c.id, 3, 'auto', null)
    repo.setSuspended([c.id], 'leech')
    scheduler.override(log.id, 4)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 3, suspended: 'leech' })
  })
})

describe('schedule reset and threshold changes', () => {
  it('a text edit without keeping the schedule clears leech status and a leech suspension', () => {
    const { repo, study, cards, add } = setup({ threshold: 3, autoSuspend: true })
    const c = add(2)
    study.manualRate(c.id, 1)
    expect(repo.getCard(c.id)!.suspended).toBe('leech')
    cards.editText(c.id, 'Q, clearer?', 'A.', false)
    const after = repo.getCard(c.id)!
    expect(after).toMatchObject({ lapses: 0, suspended: null })
    expect(isLeech(after, 3)).toBe(false)
  })

  it('a reset keeps a learner suspension', () => {
    const { repo, scheduler, cards, add } = setup({ threshold: 3 })
    const c = add(5)
    cards.suspend([c.id], true)
    scheduler.resetSchedule(c.id)
    expect(repo.getCard(c.id)).toMatchObject({ lapses: 0, suspended: 'user' })
  })

  it('lowering the threshold suspends nothing; the next crossing uses the new threshold', () => {
    const { repo, study, settings, add } = setup({ threshold: 8, autoSuspend: true })
    const old = add(5)
    const next = add(3)
    settings.threshold = 4
    expect(repo.getCard(old.id)!.suspended).toBeNull()
    expect(isLeech(repo.getCard(old.id)!, settings.threshold)).toBe(true)
    // 5 → 6 is not a crossing of 4; 3 → 4 is.
    expect(study.manualRate(old.id, 1).becameLeech).toBeUndefined()
    expect(repo.getCard(old.id)!.suspended).toBeNull()
    expect(study.manualRate(next.id, 1)).toMatchObject({ becameLeech: true, leechSuspended: true })
  })
})

/**
 * A free-text card marked by a calibrated keyword marker, in Review state with `lapses` lapses, plus appeals whose
 * agent replies from `replies`. `reads` counts reads of the leech settings; `changed` lists announced card changes.
 */
function markedSetup(over: Partial<LeechSettings>, lapses: number, replies: string[] = []) {
  const repo = memoryRepo()
  const settings: LeechSettings = { ...DEFAULT_LEECH, ...over }
  let reads = 0
  const changed: string[] = []
  const leech = pinnedLeech(() => {
    reads++
    return settings
  })
  const scheduler = new Scheduler(repo, undefined, leechHook(repo, leech, (id) => changed.push(id)))
  const profile = repo.saveMarkerProfile('jev', 'fake-1', {
    mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
  })
  const marking = new MarkingService(repo, () => new KeywordMarker({ kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }), async () => profile)
  const llm: LlmClient = { chat: async () => replies.shift() ?? 'ok' }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 1, onChange: () => {} })
  queue.stop()
  const cards = new CardService(repo, queue, marking, scheduler, () => {})
  const study = new StudyService(repo, marking, scheduler, undefined, Math.random, undefined, leech)
  const appeals = new AppealService(repo, () => llm, marking, cards, scheduler, leech)
  const deck = repo.createDeck('Econ')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.', { status: 'ready' })
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  const s = reviewState(lapses)
  repo.setFsrsState(card.id, s, s.due)
  return { repo, study, appeals, card, settings, changed, reads: () => reads }
}

const proposal = (o: object) => 'My view.\n```proposal\n' + JSON.stringify(o) + '\n```'

describe('leech crossings from marked answers and self ratings', () => {
  it('a free-text answer marked wrong reports the crossing', async () => {
    const { repo, study, card } = markedSetup({ threshold: 3, autoSuspend: true }, 2)
    const r = await study.submit(card.id, 'rates go up', 0)
    expect(r).toMatchObject({ kind: 'marked', becameLeech: true, leechSuspended: true })
    if (r.kind !== 'marked') throw new Error()
    expect(r.log?.rating).toBe(1)
    expect(repo.getCard(card.id)).toMatchObject({ lapses: 3, suspended: 'leech' })
  })

  it('a free-text answer marked correct reports no crossing', async () => {
    const { study, card } = markedSetup({ threshold: 3 }, 2)
    const r = await study.submit(card.id, 'loans cost more so people buy less', 0)
    expect(r).toMatchObject({ kind: 'marked' })
    expect((r as { becameLeech?: boolean }).becameLeech).toBeUndefined()
  })

  it('a self rating of Again reports the crossing', () => {
    const { repo, study, card } = markedSetup({ threshold: 3 }, 2)
    const r = study.selfRate(card.id, null, 1)
    expect(r).toMatchObject({ rating: 1, becameLeech: true })
    expect(r.leechSuspended).toBeUndefined()
    expect(repo.getCard(card.id)).toMatchObject({ lapses: 3, suspended: null })
  })
})

describe('leech settings read once and card changes announced', () => {
  it('a crossing rating reads the leech settings once, for both the suspension and the outcome', () => {
    const { study, card, reads } = markedSetup({ threshold: 3, autoSuspend: true }, 2)
    const before = reads()
    expect(study.manualRate(card.id, 1)).toMatchObject({ becameLeech: true, leechSuspended: true })
    expect(reads() - before).toBe(1)
  })

  it('pinning holds one snapshot: a settings change during the rating is not seen', () => {
    let threshold = 3
    const leech = pinnedLeech(() => ({ threshold, autoSuspend: false }))
    const seen = leech.pin(() => {
      const a = leech().threshold
      threshold = 9
      return [a, leech().threshold]
    })
    expect(seen).toEqual([3, 3])
    expect(leech().threshold).toBe(9)
  })

  it('pin only takes synchronous callbacks: an async one fails to type-check', async () => {
    let threshold = 3
    const leech = pinnedLeech(() => ({ threshold, autoSuspend: false }))
    // A synchronous callback compiles, pins and keeps its return type.
    const n: number = leech.pin(() => leech().threshold)
    expect(n).toBe(3)
    // The pin is released when the callback returns, so the read after the `await` would be unpinned (threshold 9).
    // Checked by `npm run typecheck` (tsconfig.node.json includes src/main/**): the directives fail if these compile.
    const late = leech.pin(
      // @ts-expect-error -- an async callback is refused: the pin would not cover the work after its await
      async () => {
        await Promise.resolve()
        return leech().threshold
      }
    )
    threshold = 9
    expect(await late).toBe(9)
    // @ts-expect-error -- any promise-returning callback is refused, not just an async function
    void withPinned(leech, () => Promise.resolve(leech().threshold))
  })

  it('an automatic suspension and its lifting by undo each announce the card', () => {
    const { study, card, changed } = markedSetup({ threshold: 3, autoSuspend: true }, 2)
    const r = study.manualRate(card.id, 1)
    expect(changed).toEqual([card.id])
    study.undo(r.id)
    expect(changed).toEqual([card.id, card.id])
  })

  it('a crossing without automatic suspension announces nothing', () => {
    const { study, card, changed } = markedSetup({ threshold: 3 }, 2)
    study.manualRate(card.id, 1)
    expect(changed).toEqual([])
  })
})

describe('appeal results report leech crossings', () => {
  it('an appeal that changes a Good rating to Again reports the crossing and the automatic suspension', async () => {
    const { repo, study, appeals, card, changed } = markedSetup({ threshold: 3, autoSuspend: true }, 2, [
      proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'It misses the point.' })
    ])
    const r = await study.submit(card.id, 'loans cost more so people buy less', 0)
    if (r.kind !== 'marked') throw new Error()
    expect(r.log?.rating).toBe(3)
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'Please look again')
    const done = await appeals.confirm(a.id)
    expect(done).toMatchObject({ becameLeech: true, leechSuspended: true })
    expect(repo.getCard(card.id)).toMatchObject({ lapses: 3, suspended: 'leech' })
    expect(changed).toEqual([card.id])
  })

  it('an appeal that crosses with automatic suspension off reports only the crossing', async () => {
    const { appeals, study, card } = markedSetup({ threshold: 3 }, 2, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'No.' })])
    const r = await study.submit(card.id, 'loans cost more so people buy less', 0)
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'Hm')
    const done = await appeals.confirm(a.id)
    expect(done.becameLeech).toBe(true)
    expect(done.leechSuspended).toBeUndefined()
  })

  it('an appeal that keeps the outcome reports no crossing', async () => {
    const { appeals, study, card } = markedSetup({ threshold: 3, autoSuspend: true }, 2, [
      proposal({ fix_type: 'learner_wrong', final_verdict: 'correct', explanation: 'Fine.' })
    ])
    const r = await study.submit(card.id, 'loans cost more so people buy less', 0)
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'Ok')
    const done = await appeals.confirm(a.id)
    expect(done.becameLeech).toBeUndefined()
  })
})
