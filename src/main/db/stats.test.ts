import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { StudyStatsService } from '../services/studyStats'
import { memoryRepo } from '../testing/helpers'
import Database from 'better-sqlite3'
import { migrate } from './connection'
import { MIGRATIONS } from './migrations'

const t0 = new Date('2026-01-01T09:00:00Z')
const days = (n: number) => new Date(t0.getTime() + n * 86_400_000)

function setup() {
  const repo = memoryRepo()
  const s = new Scheduler(repo)
  const bio = repo.createDeck('Biology')
  const chem = repo.createDeck('Chemistry')
  const card = (deckId: string) => {
    const c = repo.createCard(deckId, 'q', 'a')
    repo.setCardStatus(c.id, 'ready')
    s.ensureScheduled(c.id, t0)
    return c
  }
  return { repo, s, bio, chem, card }
}

describe('Repo.countedReviews', () => {
  it('counts a replacement but not the entry it replaced', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    const good = s.apply(c.id, 3, 'auto', null, t0)
    const easy = s.override(good.id, 4, 'auto')
    const counted = repo.countedReviews([bio.id])
    expect(counted.map((e) => e.id)).toEqual([easy.id])
    expect(counted[0].rating).toBe(4)
  })

  it('still counts reviews retired by a schedule reset', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    for (let k = 0; k < 5; k++) s.apply(c.id, 3, 'auto', null, days(k))
    s.resetSchedule(c.id, days(6))
    expect(repo.countedReviews([bio.id])).toHaveLength(5)
    expect(repo.listReviewLog(c.id)).toHaveLength(0)
  })

  it('filters by deck and start time', () => {
    const { repo, s, bio, chem, card } = setup()
    const b = card(bio.id)
    const c = card(chem.id)
    s.apply(b.id, 3, 'auto', null, t0)
    s.apply(c.id, 3, 'auto', null, t0)
    s.apply(b.id, 3, 'auto', null, days(3))
    expect(repo.countedReviews([bio.id])).toHaveLength(2)
    expect(repo.countedReviews([bio.id, chem.id])).toHaveLength(3)
    expect(repo.countedReviews([bio.id], days(1).toISOString())).toHaveLength(1)
    expect(repo.countedReviews([])).toEqual([])
  })
})

describe('Repo.recentAnswerDurations', () => {
  it('returns timed counted reviews newest first, without double-counting replacements', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    const a = s.apply(c.id, 3, 'auto', null, t0, 10_000)
    s.override(a.id, 4, 'auto')
    s.apply(c.id, 3, 'manual', null, days(1))
    s.apply(c.id, 3, 'manual', null, days(2), 30_000)
    expect(repo.recentAnswerDurations(50)).toEqual([30_000, 10_000])
  })
})

describe('Repo.readySchedules', () => {
  it('lists only ready cards in the decks', () => {
    const { repo, bio, chem, card } = setup()
    const b = card(bio.id)
    const other = card(bio.id)
    card(chem.id)
    repo.setCardStatus(other.id, 'needs_attention', 'x')
    expect(repo.readySchedules([bio.id]).map((r) => r.card_id)).toEqual([b.id])
  })
})

describe('undone reviews', () => {
  it('are left out of counted reviews, review days and recent durations', () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    const kept = s.apply(c.id, 3, 'auto', null, t0, 10_000)
    const undone = s.apply(c.id, 1, 'auto', null, days(1), 20_000)
    s.undo(undone.id, days(1))
    expect(repo.countedReviews([bio.id]).map((e) => e.id)).toEqual([kept.id])
    expect(repo.countedReviewDays([bio.id])).toHaveLength(1)
    expect(repo.recentAnswerDurations(50)).toEqual([10_000])
  })

  it("undoing a card's only review leaves retention, maturity and the heatmap as before it", () => {
    const { repo, s, bio, card } = setup()
    const c = card(bio.id)
    const stats = new StudyStatsService(repo, () => new Date(t0.getTime() + 3_600_000))
    const before = { stats: stats.stats([bio.id], 0), history: stats.history([bio.id], 0) }
    const log = s.apply(c.id, 3, 'auto', null, t0, 5_000)
    expect(stats.history([bio.id], 0)).not.toEqual(before.history)
    s.undo(log.id)
    expect(repo.countedReviews([bio.id])).toEqual([])
    expect({ stats: stats.stats([bio.id], 0), history: stats.history([bio.id], 0) }).toEqual(before)
  })
})

describe('due-card queries agree', () => {
  it('dueCards, dueCardStates, readySchedules and deckStats apply the same suspended/buried rule', () => {
    const { repo, bio, card } = setup()
    const at = days(1).toISOString()
    const plain = card(bio.id)
    const suspended = card(bio.id)
    const buriedNow = card(bio.id)
    const buriedOver = card(bio.id)
    const leech = card(bio.id)
    const notDue = card(bio.id)
    const notReady = card(bio.id)
    repo.setSuspended([suspended.id], 'user')
    repo.setSuspended([leech.id], 'leech')
    repo.setBuried([buriedNow.id], days(2).toISOString())
    repo.setBuried([buriedOver.id], days(0.5).toISOString())
    repo.setFsrsState(notDue.id, repo.getFsrsState(notDue.id)!.state, days(3).toISOString())
    repo.setCardStatus(notReady.id, 'needs_attention')

    const due = repo.dueCards([bio.id], at)
    const ids = due.map((d) => d.card.id).sort()
    expect(ids).toEqual([plain.id, buriedOver.id].sort())
    expect([...repo.dueCardStates([bio.id], at).keys()].sort()).toEqual(ids)
    const schedules = repo.readySchedules([bio.id])
    expect(schedules.filter((s) => s.due_at <= at).map((s) => s.card_id).sort()).toEqual(ids)
    expect(repo.deckStats(at)[bio.id].due).toBe(ids.length)
    // Unsuspended cards are scheduled at the later of their due date and burial end, in both queries.
    expect(schedules.map((s) => s.card_id).sort()).toEqual([plain.id, buriedNow.id, buriedOver.id, notDue.id].sort())
    expect(schedules.find((s) => s.card_id === buriedNow.id)!.due_at).toBe(days(2).toISOString())
    expect(schedules.find((s) => s.card_id === buriedOver.id)!.due_at).toBe(days(0.5).toISOString())
    expect(schedules.find((s) => s.card_id === plain.id)!.due_at).toBe(repo.getFsrsState(plain.id)!.due_at)
    for (const d of due) expect(schedules.find((s) => s.card_id === d.card.id)!.due_at).toBe(d.due_at)
    expect(repo.dueCards([bio.id], days(2).toISOString()).map((d) => d.card.id)).toContain(buriedNow.id)
  })

  it('migration 15 adds the columns and only accepts known suspension reasons', () => {
    const { repo, bio, card } = setup()
    const c = card(bio.id)
    expect(repo.getCard(c.id)).toMatchObject({ suspended: null, buried_until: null })
    expect(() => repo.db.prepare("UPDATE cards SET suspended = 'other' WHERE id = ?").run(c.id)).toThrow(/CHECK/)
    expect(repo.db.prepare('SELECT 1 FROM schema_migrations WHERE id = 15').get()).toBeTruthy()
  })

  it('migration 15 applies to a database that already has 16', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    migrate(db, MIGRATIONS.filter((m) => m.id <= 14 || m.id === 16))
    const cols = () => (db.prepare('PRAGMA table_info(cards)').all() as { name: string }[]).map((c) => c.name)
    expect(cols()).not.toContain('suspended')
    migrate(db)
    const applied = (db.prepare('SELECT id FROM schema_migrations ORDER BY id').all() as { id: number }[]).map((r) => r.id)
    expect(applied).toContain(15)
    expect(applied).toEqual(MIGRATIONS.map((m) => m.id).sort((a, b) => a - b))
    expect(cols()).toEqual(expect.arrayContaining(['suspended', 'buried_until']))
    expect((db.prepare('PRAGMA table_info(decks)').all() as { name: string }[]).map((c) => c.name)).toContain('new_per_day')
  })
})
