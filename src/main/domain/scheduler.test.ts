import { describe, expect, it } from 'vitest'
import type { FsrsSettings } from '@shared/types'
import { ConfigStore, DEFAULT_CONFIG, type Cipher } from '../config'
import { memoryRepo } from '../testing/helpers'
import { cardParams, DEFAULT_FSRS_SETTINGS, effectiveRetention, emptyState, fsrsFor, Scheduler, step, type StoredFsrs } from './scheduler'

function setup() {
  const repo = memoryRepo()
  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'q', 'a')
  repo.setCardStatus(card.id, 'ready')
  return { repo, card, s: new Scheduler(repo) }
}

const t0 = new Date('2026-01-01T09:00:00Z')
const days = (n: number) => new Date(t0.getTime() + n * 86_400_000)

describe('Scheduler', () => {
  it('new card is due immediately', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    expect(repo.getFsrsState(card.id)!.due_at).toBe(t0.toISOString())
    expect(repo.dueCards([card.deck_id], t0.toISOString())).toHaveLength(1)
  })

  it('due queue excludes non-ready cards', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    repo.setCardStatus(card.id, 'needs_attention', 'x')
    expect(repo.dueCards([card.deck_id], t0.toISOString())).toHaveLength(0)
  })

  it('writes a log entry with before/after state', () => {
    const { card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const log = s.apply(card.id, 3, 'auto', null, t0)
    expect(log.source).toBe('auto')
    expect((log.state_before as StoredFsrs).reps).toBe(0)
    expect((log.state_after as StoredFsrs).reps).toBe(1)
  })

  it('override of the latest review equals applying the corrected rating originally', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const log = s.apply(card.id, 1, 'auto', null, t0)
    s.override(log.id, 3)
    const expected = step(emptyState(t0), 3, t0)
    expect(repo.getFsrsState(card.id)!.due_at).toBe(expected.due)
    const all = repo.listReviewLog(card.id, true)
    expect(all).toHaveLength(2)
    expect(all.find((e) => e.id === log.id)!.superseded_by).not.toBeNull()
  })

  it('override of an older review replays later reviews on top', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const first = s.apply(card.id, 1, 'auto', null, t0)
    s.apply(card.id, 3, 'auto', null, days(1))
    s.override(first.id, 3)

    let st = step(emptyState(t0), 3, t0)
    st = step(st, 3, days(1))
    expect(repo.getFsrsState(card.id)!.due_at).toBe(st.due)
    const live = repo.listReviewLog(card.id)
    expect(live.map((e) => e.rating)).toEqual([3, 3])
  })

  it('cannot override an entry twice', () => {
    const { card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const log = s.apply(card.id, 1, 'auto', null, t0)
    s.override(log.id, 3)
    expect(() => s.override(log.id, 4)).toThrow()
  })

  it('keeps the answer duration on Easy upgrades and appeal overrides', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const first = s.apply(card.id, 3, 'auto', null, t0, 40_000)
    expect(first.answer_ms).toBe(40_000)
    const easy = s.override(first.id, 4, 'auto')
    expect(easy.answer_ms).toBe(40_000)
    const appeal = s.override(easy.id, 1)
    expect(appeal.answer_ms).toBe(40_000)
    const all = repo.listReviewLog(card.id, true)
    expect(all.map((e) => e.answer_ms)).toEqual([40_000, 40_000, 40_000])
    // Replaying later reviews leaves durations alone.
    s.apply(card.id, 3, 'auto', null, days(2), 10_000)
    s.override(appeal.id, 3)
    expect(repo.listReviewLog(card.id).map((e) => e.answer_ms)).toEqual([40_000, 10_000])
  })

  it('stores null when a review is not timed', () => {
    const { card, s } = setup()
    s.ensureScheduled(card.id, t0)
    expect(s.apply(card.id, 3, 'manual', null, t0).answer_ms).toBeNull()
  })
})

describe('Scheduler.undo', () => {
  /** The card's schedule and full log, to show a refused undo changed nothing. */
  const snapshot = (repo: ReturnType<typeof setup>['repo'], cardId: string) => ({
    fsrs: repo.getFsrsState(cardId),
    log: repo.listReviewLog(cardId, true)
  })

  it('undoing Good after Again restores the state right after Again and keeps the Good entry', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    s.apply(card.id, 1, 'auto', null, t0)
    const afterAgain = repo.getFsrsState(card.id)!
    const good = s.apply(card.id, 3, 'auto', null, days(1))
    const res = s.undo(good.id, days(1))
    expect(repo.getFsrsState(card.id)).toEqual(afterAgain)
    expect(res.due_at).toBe(afterAgain.due_at)
    const kept = repo.getReviewLog(good.id)!
    expect(kept.undone_at).toBe(days(1).toISOString())
    expect(kept.superseded_by).toBeNull()
    expect(repo.listReviewLog(card.id).map((e) => e.rating)).toEqual([1])
  })

  it("undoing a card's only review restores that review's state before, which replay can't", () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const only = s.apply(card.id, 3, 'auto', null, t0)
    s.undo(only.id)
    expect(repo.getFsrsState(card.id)).toEqual({ state: only.state_before, due_at: emptyState(t0).due })
    expect(repo.listReviewLog(card.id)).toEqual([])
    expect(repo.listReviewLog(card.id, true)).toHaveLength(1)
  })

  it('undoing an Easy upgrade returns the card to its state before that review', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    s.apply(card.id, 1, 'auto', null, t0)
    const afterAgain = repo.getFsrsState(card.id)!
    const good = s.apply(card.id, 3, 'auto', null, days(1))
    const easy = s.override(good.id, 4, 'auto')
    s.undo(easy.id)
    expect(repo.getFsrsState(card.id)).toEqual(afterAgain)
    // The replaced Good rating stays replaced: the whole review is undone.
    expect(repo.listReviewLog(card.id).map((e) => e.rating)).toEqual([1])
  })

  it('refuses entries that are not the latest live one, already undone, replaced or retired by a reset', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const first = s.apply(card.id, 1, 'auto', null, t0)
    const second = s.apply(card.id, 3, 'auto', null, days(1))
    let before = snapshot(repo, card.id)
    expect(() => s.undo(first.id)).toThrow('Only the card’s latest rating can be undone')
    expect(snapshot(repo, card.id)).toEqual(before)

    s.undo(second.id)
    before = snapshot(repo, card.id)
    expect(() => s.undo(second.id)).toThrow('already been undone')
    expect(() => s.undo('nope')).toThrow('no longer exists')
    expect(snapshot(repo, card.id)).toEqual(before)

    const easy = s.override(first.id, 4, 'auto')
    before = snapshot(repo, card.id)
    expect(() => s.undo(first.id)).toThrow('replaced by another rating')
    expect(snapshot(repo, card.id)).toEqual(before)

    s.resetSchedule(card.id, days(2))
    before = snapshot(repo, card.id)
    expect(() => s.undo(easy.id)).toThrow('schedule was reset')
    expect(snapshot(repo, card.id)).toEqual(before)
  })

  it('an undone entry is not overridden, and later ratings build on the restored state', () => {
    const { repo, card, s } = setup()
    s.ensureScheduled(card.id, t0)
    const again = s.apply(card.id, 1, 'auto', null, t0)
    const good = s.apply(card.id, 3, 'auto', null, days(1))
    s.undo(good.id)
    expect(() => s.override(good.id, 4)).toThrow('was undone')
    s.apply(card.id, 4, 'manual', null, days(2))
    // Replaying (an override of an earlier entry) skips the undone entry.
    s.override(again.id, 3)
    let st = step(emptyState(t0), 3, t0)
    st = step(st, 4, days(2))
    expect(repo.getFsrsState(card.id)!.due_at).toBe(st.due)
  })
})

describe('scheduling parameters', () => {
  const plainCipher: Cipher = { isAvailable: () => true, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() }
  const intervalDays = (s: StoredFsrs, at: Date) => (new Date(s.due).getTime() - at.getTime()) / 86_400_000
  /** A mature review card last reviewed at t0, due 30 days later. */
  const mature = (): StoredFsrs => ({
    ...emptyState(t0),
    due: days(30).toISOString(),
    stability: 120,
    difficulty: 5,
    elapsed_days: 20,
    scheduled_days: 30,
    reps: 8,
    lapses: 0,
    state: 2,
    last_review: t0.toISOString()
  })

  /** Bio (0.8) with subdeck Cell, plus Other without an override; one ready card in each; settings from a ConfigStore. */
  function world() {
    const repo = memoryRepo()
    const config = new ConfigStore(repo, plainCipher)
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    const other = repo.createDeck('Other')
    const card = (deckId: string) => {
      const c = repo.createCard(deckId, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      return c.id
    }
    repo.setDeckRetention(bio.id, 0.8)
    const params = cardParams(repo, () => config.get().fsrs!)
    return { repo, config, bio, cell, params, s: new Scheduler(repo, params), bioCard: card(bio.id), cellCard: card(cell.id), otherCard: card(other.id) }
  }

  it('defaults to retention 0.9, a 36500-day maximum and fuzz on', () => {
    expect(DEFAULT_FSRS_SETTINGS).toEqual({ desiredRetention: 0.9, maximumInterval: 36500, enableFuzz: true })
    const { params, otherCard } = world()
    expect(params(otherCard)).toEqual(DEFAULT_FSRS_SETTINGS)
  })

  it('effectiveRetention: the override when there is one, else the global setting', () => {
    const g = { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.85 }
    expect(effectiveRetention(0.8, g)).toBe(0.8)
    expect(effectiveRetention(null, g)).toBe(0.85)
    expect(effectiveRetention(undefined, g)).toBe(0.85)
  })

  it("a deck's lower retention gives a longer interval for the same card state rated Good twice", () => {
    const { s, repo, bioCard, otherCard } = world()
    for (const id of [bioCard, otherCard]) {
      s.ensureScheduled(id, t0)
      s.apply(id, 3, 'manual', null, t0)
      s.apply(id, 3, 'manual', null, days(1))
    }
    const bio = repo.getFsrsState(bioCard)!.state as StoredFsrs
    const other = repo.getFsrsState(otherCard)!.state as StoredFsrs
    expect(bio.scheduled_days).toBeGreaterThan(other.scheduled_days)
    expect(other).toEqual(step(step(emptyState(t0), 3, t0, { ...DEFAULT_FSRS_SETTINGS }), 3, days(1)))
    expect(bio).toEqual(step(step(emptyState(t0), 3, t0, { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.8 }), 3, days(1), { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.8 }))
  })

  it("a subdeck without an override uses its parent's; its own override wins; clearing falls back to the global value", () => {
    const { repo, config, bio, cell, params, cellCard } = world()
    expect(params(cellCard).desiredRetention).toBe(0.8)
    repo.setDeckRetention(cell.id, 0.95)
    expect(params(cellCard).desiredRetention).toBe(0.95)
    repo.setDeckRetention(cell.id, null)
    repo.setDeckRetention(bio.id, null)
    config.save({ ...DEFAULT_CONFIG, fsrs: { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.85 } })
    expect(params(cellCard).desiredRetention).toBe(0.85)
  })

  it('Cell under Bio (0.8) is scheduled exactly as with retention 0.8', () => {
    const { s, repo, cellCard } = world()
    s.ensureScheduled(cellCard, t0)
    s.apply(cellCard, 4, 'manual', null, t0)
    expect(repo.getFsrsState(cellCard)!.state).toEqual(step(emptyState(t0), 4, t0, { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.8 }))
  })

  it('a 30-day maximum caps a mature card rated Easy, even where the library would go past it', () => {
    const cap: FsrsSettings = { ...DEFAULT_FSRS_SETTINGS, maximumInterval: 30 }
    // Without the cut, keeping Easy longer than Good pushes it past the cap.
    expect(fsrsFor({ ...cap, enableFuzz: false }).next({ ...mature(), due: days(30), last_review: t0 } as never, days(30), 4).card.scheduled_days).toBeGreaterThan(30)
    for (const enableFuzz of [true, false]) {
      const after = step(mature(), 4, days(30), { ...cap, enableFuzz })
      expect(intervalDays(after, days(30))).toBeLessThanOrEqual(30)
      expect(after.scheduled_days).toBeLessThanOrEqual(30)
    }
    const { repo, config, s, otherCard } = world()
    config.save({ ...DEFAULT_CONFIG, fsrs: cap })
    s.ensureScheduled(otherCard, t0)
    repo.setFsrsState(otherCard, mature(), mature().due)
    s.apply(otherCard, 4, 'manual', null, days(30))
    expect(intervalDays(repo.getFsrsState(otherCard)!.state as StoredFsrs, days(30))).toBeLessThanOrEqual(30)
  })

  it('a retention change leaves due dates alone until the next rating, which uses the new value', () => {
    const { repo, config, s, otherCard } = world()
    s.ensureScheduled(otherCard, t0)
    s.apply(otherCard, 3, 'manual', null, t0)
    s.apply(otherCard, 3, 'manual', null, days(1))
    const before = repo.getFsrsState(otherCard)!
    config.save({ ...DEFAULT_CONFIG, fsrs: { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.85 } })
    expect(repo.getFsrsState(otherCard)).toEqual(before)
    s.apply(otherCard, 3, 'manual', null, days(5))
    expect(repo.getFsrsState(otherCard)!.state).toEqual(step(before.state as StoredFsrs, 3, days(5), { ...DEFAULT_FSRS_SETTINGS, desiredRetention: 0.85 }))
  })

  it('fuzz is seeded from the state and review time: replaying the same history gives identical states', () => {
    const fuzz = { ...DEFAULT_FSRS_SETTINGS, enableFuzz: true }
    // Fuzz is really on: across review times it moves some intervals away from the unfuzzed ones.
    const moved = Array.from({ length: 10 }, (_, i) => days(30 + i)).filter(
      (at) => step(mature(), 3, at, fuzz).due !== step(mature(), 3, at, { ...fuzz, enableFuzz: false }).due
    )
    expect(moved.length).toBeGreaterThan(0)
    const { repo, s, otherCard } = world()
    s.ensureScheduled(otherCard, t0)
    const first = s.apply(otherCard, 1, 'auto', null, t0)
    s.apply(otherCard, 3, 'auto', null, days(1))
    s.apply(otherCard, 3, 'auto', null, days(4))
    s.apply(otherCard, 4, 'auto', null, days(15))
    s.override(first.id, 3)
    const snapshot = () => ({ fsrs: repo.getFsrsState(otherCard), log: repo.listReviewLog(otherCard).map((e) => [e.state_before, e.state_after]) })
    const once = snapshot()
    s.replay(otherCard)
    expect(snapshot()).toEqual(once)
    let st = emptyState(t0)
    for (const [g, at] of [[3, t0], [3, days(1)], [3, days(4)], [4, days(15)]] as const) st = step(st, g, at, fuzz)
    expect(once.fsrs!.state).toEqual(st)
  })

  it('short intervals are not fuzzed: with fuzz on, 1- and 2-day intervals stay exact across review times', () => {
    const fuzz = { ...DEFAULT_FSRS_SETTINGS, enableFuzz: true }
    /** A review card with low stability, last reviewed at t0; rated Hard it gets a 1- or 2-day interval. */
    const weak = (stability: number): StoredFsrs => ({ ...mature(), stability, due: days(1).toISOString(), scheduled_days: 1 })
    for (const [stability, expected] of [[0.3, 1], [1, 2]] as const) {
      for (let k = 0; k < 12; k++) {
        const at = new Date(days(1).getTime() + k * 45 * 60_000)
        const after = step(weak(stability), 2, at, fuzz)
        expect(after.scheduled_days).toBe(expected)
        expect(intervalDays(after, at)).toBe(expected)
        expect(after).toEqual(step(weak(stability), 2, at, { ...fuzz, enableFuzz: false }))
      }
    }
  })
})

describe('Scheduler lapses hook', () => {
  it('hears every change to a card’s lapses (rating, replay, undo, reset) and nothing else', () => {
    const repo = memoryRepo()
    const card = repo.createCard(repo.createDeck('d').id, 'q', 'a')
    const heard: [number, number][] = []
    const s = new Scheduler(repo, undefined, (id, before, after) => {
      expect(id).toBe(card.id)
      heard.push([before, after])
    })
    s.ensureScheduled(card.id, t0)
    s.apply(card.id, 3, 'manual', null, t0)
    s.apply(card.id, 3, 'manual', null, days(1))
    expect(heard).toEqual([])
    const lapse = s.apply(card.id, 1, 'manual', null, days(4))
    expect(heard).toEqual([[0, 1]])
    s.undo(lapse.id, days(4))
    expect(heard).toEqual([[0, 1], [1, 0]])
    const again = s.apply(card.id, 1, 'manual', null, days(4))
    s.override(again.id, 3)
    expect(heard).toEqual([[0, 1], [1, 0], [0, 1], [1, 0]])
    s.override(s.apply(card.id, 1, 'manual', null, days(5)).id, 1, 'manual')
    s.resetSchedule(card.id, days(6))
    expect(heard.slice(4)).toEqual([[0, 1], [1, 0]])
  })
})
