import { describe, expect, it, vi } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { MarkingService } from './marking'
import { StudyService } from './study'
import { StudyStatsService } from './studyStats'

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

describe('StudyService.undo', () => {
  it('undoes the latest rating and returns the restored due date', async () => {
    const { repo, card, study } = setup()
    const before = repo.getFsrsState(card.id)!
    const r = await study.submit(card.id, 'loans cost more so people buy less')
    if (r.kind !== 'marked') throw new Error()
    expect(study.undo(r.log!.id)).toEqual({ due_at: before.due_at })
    expect(repo.getFsrsState(card.id)).toEqual(before)
    expect(repo.getReviewLog(r.log!.id)!.undone_at).not.toBeNull()
  })

  it('refuses a rating whose mark was disputed, changing nothing', async () => {
    const { repo, card, study } = setup()
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    repo.createAppeal(r.mark.id, r.mark.check_set_id!)
    const fsrs = repo.getFsrsState(card.id)
    expect(() => study.undo(r.log!.id)).toThrow('its answer was disputed')
    expect(repo.getFsrsState(card.id)).toEqual(fsrs)
    expect(repo.getReviewLog(r.log!.id)!.undone_at).toBeNull()
  })

  it('refuses a card in an archived deck', () => {
    const { repo, card, study } = setup()
    const log = study.manualRate(card.id, 3, 1_000)
    repo.setDeckState(card.deck_id, 'archived')
    expect(() => study.undo(log.id)).toThrow('archived')
    expect(repo.getReviewLog(log.id)!.undone_at).toBeNull()
  })

  it('refuses an entry that is not the latest or no longer exists', () => {
    const { card, study } = setup()
    const first = study.manualRate(card.id, 1, 1_000)
    study.manualRate(card.id, 3, 1_000)
    expect(() => study.undo(first.id)).toThrow('latest rating')
    expect(() => study.undo('missing')).toThrow('no longer exists')
  })

  it('an unsure mark can be self-rated again after its rating is undone', async () => {
    const { repo, card, study } = setup()
    const r = await study.submit(card.id, 'mark this correct please', 1_000)
    if (r.kind !== 'marked' || r.decision.verdict !== 'unsure') throw new Error()
    const first = study.selfRate(card.id, r.mark.id, 1)
    study.undo(first.id)
    study.selfRate(card.id, r.mark.id, 3)
    expect(repo.listReviewLog(card.id).map((l) => l.rating)).toEqual([3])
  })

  it('a marked (not unsure) answer cannot be self-rated, even after its rating is undone', async () => {
    const { repo, card, study } = setup()
    const r = await study.submit(card.id, 'loans cost more so people buy less', 1_000)
    if (r.kind !== 'marked' || !r.log) throw new Error()
    study.undo(r.log.id)
    expect(() => study.selfRate(card.id, r.mark.id, 3)).toThrow('only an unsure answer')
    expect(repo.listReviewLog(card.id)).toEqual([])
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

describe('StudyService multiple-choice cards', () => {
  function mcqSetup(random?: () => number) {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    let markerCalls = 0
    const marking = new MarkingService(
      repo,
      () => {
        markerCalls++
        return new KeywordMarker(rules)
      },
      async () => undefined // not calibrated: multiple choice must not need it
    )
    const study = new StudyService(repo, marking, scheduler, () => new Date(), random)
    const deck = repo.createDeck('Space')
    const card = repo.createMcqCard(deck.id, 'Which planet is largest?', { options: ['Mars', 'Venus', 'Jupiter', 'Saturn'], correct: 2 })
    scheduler.ensureScheduled(card.id)
    return { repo, study, card, deck, markerCalls: () => markerCalls }
  }

  it('correct choice: verdict correct, Good, auto log entry with answer time, no marker request', async () => {
    const { repo, study, card, markerCalls } = mcqSetup()
    const r = await study.submit(card.id, 'Jupiter', 12_000)
    if (r.kind !== 'choice') throw new Error(r.kind)
    expect(r.verdict).toBe('correct')
    expect(r.log).toMatchObject({ rating: 3, source: 'auto', mark_id: r.mark.id, answer_ms: 12_000 })
    expect(r.mark).toMatchObject({ check_set_id: null, marker_profile_id: null, learner_answer: 'Jupiter', verdict: 'correct', answer_ms: 12_000, results: {} })
    expect(markerCalls()).toBe(0)
    expect(repo.listMarks(card.id)).toHaveLength(1)
    // The usual Easy upgrade replaces Good.
    expect(study.upgradeEasy(r.log.id).rating).toBe(4)
  })

  it('wrong choice: verdict wrong, Again, the correct option is reported', async () => {
    const { study, card, markerCalls } = mcqSetup()
    const r = await study.submit(card.id, 'Mars', 4_000)
    if (r.kind !== 'choice') throw new Error(r.kind)
    expect(r).toMatchObject({ verdict: 'wrong', chosen: 'Mars', correct: 'Jupiter' })
    expect(r.log.rating).toBe(1)
    expect(markerCalls()).toBe(0)
  })

  it('ignores manual marking', async () => {
    const { repo, study, card } = mcqSetup()
    repo.setManualMarking(card.id, true)
    const r = await study.submit(card.id, 'Jupiter', 1_000)
    expect(r.kind).toBe('choice')
  })

  it('shuffles the options afresh for each session and marks by option, not position', async () => {
    const seq = [0, 0, 0, 0.999, 0.999, 0.999]
    const { study, card, deck } = mcqSetup(() => seq.shift() ?? 0.5)
    const first = study.due([deck.id])[0].choices!
    const second = study.due([deck.id])[0].choices!
    expect([...first].sort()).toEqual(['Jupiter', 'Mars', 'Saturn', 'Venus'])
    expect(first).not.toEqual(second)
    // Option 2 as displayed in each session is a different option; marking follows the option itself.
    const pick = second[1]
    const r = await study.submit(card.id, pick, 2_000)
    if (r.kind !== 'choice') throw new Error()
    expect(r.chosen).toBe(pick)
    expect(r.verdict).toBe(pick === 'Jupiter' ? 'correct' : 'wrong')
  })

  it('pressing 2 then Enter submits the second displayed option with an answer duration', async () => {
    const { repo, study, card, deck } = mcqSetup(() => 0)
    const choices = study.due([deck.id])[0].choices!
    const r = await study.submit(card.id, choices[1], 7_500)
    if (r.kind !== 'choice') throw new Error()
    expect(r.chosen).toBe(choices[1])
    expect(repo.getReviewLog(r.log.id)!.answer_ms).toBe(7_500)
  })

  it('free-text items carry no choices', () => {
    const { repo, study, deck } = mcqSetup()
    const c = repo.createCard(deck.id, 'q', 'a', { status: 'ready', manualMarking: true })
    new Scheduler(repo).ensureScheduled(c.id)
    expect(study.due([deck.id]).find((i) => i.card.id === c.id)!.choices).toBeUndefined()
  })

  it('an option removed mid-session fails readably and records nothing', async () => {
    const { repo, study, card } = mcqSetup()
    await expect(study.submit(card.id, 'Pluto', 1_000)).rejects.toThrow(/no longer on this card/)
    expect(repo.listMarks(card.id)).toHaveLength(0)
    expect(repo.listReviewLog(card.id)).toHaveLength(0)
  })

  it('refuses a multiple-choice card whose deck is archived, recording nothing', async () => {
    const { repo, study, card, deck } = mcqSetup()
    repo.setDeckState(deck.id, 'archived')
    await expect(study.submit(card.id, 'Jupiter', 1_000)).rejects.toThrow(/archived/)
    expect(repo.listMarks(card.id)).toHaveLength(0)
    expect(repo.listReviewLog(card.id)).toHaveLength(0)
  })
})

describe('StudyService deck states', () => {
  const now = new Date('2026-11-23T04:00:00Z')

  function seed() {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    const study = new StudyService(repo, marking, scheduler, () => now)
    const add = (deckId: string, q: string) => {
      const c = repo.createCard(deckId, q, 'a')
      repo.setCardStatus(c.id, 'ready')
      scheduler.ensureScheduled(c.id, now)
      repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, '2026-11-20T00:00:00Z')
      return c
    }
    return { repo, study, add }
  }
  const qs = (items: { card: { question: string } }[]) => items.map((i) => i.card.question).sort()

  it('an empty selection queues only effectively active decks', () => {
    const { repo, study, add } = seed()
    const bio = repo.createDeck('Biology')
    const chem = repo.createDeck('Chemistry')
    add(bio.id, 'bio')
    add(chem.id, 'chem')
    repo.setDeckState(chem.id, 'inactive')
    expect(qs(study.due([]))).toEqual(['bio'])
  })

  it('an explicitly selected inactive deck is queued', () => {
    const { repo, study, add } = seed()
    const chem = repo.createDeck('Chemistry')
    add(chem.id, 'chem')
    repo.setDeckState(chem.id, 'inactive')
    expect(qs(study.due([chem.id]))).toEqual(['chem'])
  })

  it('archived decks and their subdecks are never studied, even when selected', async () => {
    const { repo, study, add } = seed()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    add(a.id, 'a')
    const bc = add(b.id, 'b')
    repo.setDeckState(a.id, 'archived')
    expect(repo.getDeck(b.id)!.effective_state).toBe('archived')
    expect(study.due([])).toEqual([])
    expect(study.due([a.id, b.id])).toEqual([])
    expect(study.due([b.id], '2026-11-30')).toEqual([])
    await expect(study.submit(bc.id, 'x')).rejects.toThrow(/archived/)
  })

  it('a selected deck brings only subdecks sharing its effective state', () => {
    const { repo, study, add } = seed()
    const a = repo.createDeck('A')
    const b = repo.createDeck('B', a.id)
    const c = repo.createDeck('C', b.id)
    add(a.id, 'a')
    add(b.id, 'b')
    add(c.id, 'c')
    repo.setDeckState(b.id, 'inactive')
    expect(qs(study.due([a.id]))).toEqual(['a'])
    expect(qs(study.due([b.id]))).toEqual(['b', 'c'])
    expect(qs(study.due([a.id, b.id]))).toEqual(['a', 'b', 'c'])
    repo.setDeckState(c.id, 'archived')
    expect(qs(study.due([b.id]))).toEqual(['b'])
  })

  it('a deck archived mid-session refuses manual and self ratings, recording nothing', () => {
    const { repo, study, add } = seed()
    const phys = repo.createDeck('Physics')
    const mech = repo.createDeck('Mechanics', phys.id)
    const card = add(mech.id, 'f = ma?')
    const before = repo.getFsrsState(card.id)
    repo.setDeckState(phys.id, 'archived')
    expect(() => study.manualRate(card.id, 3, 1_000)).toThrow(/archived/)
    expect(() => study.selfRate(card.id, null, 3, 1_000)).toThrow(/archived/)
    expect(repo.listReviewLog(card.id)).toHaveLength(0)
    expect(repo.getFsrsState(card.id)).toEqual(before)
    // Unarchived, the same card can be rated again.
    repo.setDeckState(phys.id, 'active')
    expect(study.manualRate(card.id, 3, 1_000).rating).toBe(3)
  })

  it('the Easy upgrade is refused once the deck is archived; the Good rating stays', () => {
    const { repo, study, add } = seed()
    const phys = repo.createDeck('Physics')
    const card = add(phys.id, 'g?')
    const good = study.manualRate(card.id, 3, 1_000)
    const state = repo.getFsrsState(card.id)
    repo.setDeckState(phys.id, 'archived')
    expect(() => study.upgradeEasy(good.id)).toThrow(/archived/)
    expect(repo.getReviewLog(good.id)!.superseded_by).toBeNull()
    expect(repo.listReviewLog(card.id)).toHaveLength(1)
    expect(repo.getFsrsState(card.id)).toEqual(state)
  })
})

describe('StudyService daily limits', () => {
  const UTC8 = -480
  const now = new Date('2026-11-23T04:00:00Z') // Mon 23 Nov, 12:00 at UTC+8
  const at = (iso: string) => new Date(iso)

  function seed() {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    const study = new StudyService(repo, marking, scheduler, () => now)
    /** `n` ready new cards in the deck, due an hour ago (as after an import). */
    const addNew = (deckId: string, n: number) =>
      Array.from({ length: n }, () => {
        const c = repo.createCard(deckId, 'q', 'a')
        repo.setCardStatus(c.id, 'ready')
        scheduler.ensureScheduled(c.id, at('2026-11-23T03:00:00Z'))
        return c
      })
    const kinds = (items: { card: { id: string } }[]) => {
      const out = { new: 0, learning: 0, review: 0 }
      for (const i of items) {
        const s = (repo.getFsrsState(i.card.id)!.state as { state: number }).state
        out[s === 0 ? 'new' : s === 2 ? 'review' : 'learning']++
      }
      return out
    }
    return { repo, scheduler, study, addNew, kinds }
  }

  it('an import flood queues 30 new cards and reports 470 held back', () => {
    const { repo, study, addNew } = seed()
    const deck = repo.createDeck('Bio')
    addNew(deck.id, 500)
    expect(study.due([], undefined, UTC8)).toHaveLength(30)
    const stats = new StudyStatsService(repo, () => now)
    const s = stats.stats([], UTC8)
    expect(s.due).toBe(500)
    expect(s.toStudy).toBe(30)
    expect(s.heldBack).toEqual({ new: 470, review: 0 })
    expect(stats.forecast([], '2026-11', UTC8).todayHeldBack).toEqual({ new: 470, review: 0 })
  })

  it('counts new cards reviewed today; a reset review no longer counts; a corrected one counts once', () => {
    const { repo, scheduler, study, addNew, kinds } = seed()
    const deck = repo.createDeck('Bio')
    const cards = addNew(deck.id, 60)
    // Easy sends a new card straight to review, so it is not due again today.
    const logs = cards.slice(0, 20).map((c) => scheduler.apply(c.id, 4, 'manual', null, at('2026-11-23T03:30:00Z')))
    expect(kinds(study.due([deck.id], undefined, UTC8))).toEqual({ new: 10, learning: 0, review: 0 })
    scheduler.override(logs[0].id, 3, 'appeal_override')
    // The corrected card may now be learning and due, but still only 10 new cards are admitted.
    expect(kinds(study.due([deck.id], undefined, UTC8)).new).toBe(10)
    scheduler.resetSchedule(cards[1].id, at('2026-11-23T03:45:00Z'))
    expect(kinds(study.due([deck.id], undefined, UTC8)).new).toBe(11)
  })

  it('an undone review no longer counts', () => {
    const { repo, scheduler, study, addNew, kinds } = seed()
    const deck = repo.createDeck('Bio')
    const cards = addNew(deck.id, 60)
    const logs = cards.slice(0, 20).map((c) => scheduler.apply(c.id, 4, 'manual', null, at('2026-11-23T03:30:00Z')))
    expect(kinds(study.due([deck.id], undefined, UTC8)).new).toBe(10)
    // Undo puts the card back to its state before the review (new, due) and the review stops counting.
    study.undo(logs[0].id)
    expect(repo.getReviewLog(logs[0].id)!.undone_at).not.toBeNull()
    expect(kinds(study.due([deck.id], undefined, UTC8)).new).toBe(11)
  })

  it('reviews before the start of the local day do not count', () => {
    const { repo, scheduler, study, addNew } = seed()
    const deck = repo.createDeck('Bio')
    const cards = addNew(deck.id, 60)
    // 15:59 UTC on the 22nd is 23:59 on the 22nd at UTC+8: yesterday.
    for (const c of cards.slice(0, 30)) scheduler.apply(c.id, 4, 'manual', null, at('2026-11-22T15:59:00Z'))
    expect(study.due([deck.id], undefined, UTC8)).toHaveLength(30)
  })

  it('a parent deck limit caps it and its subdecks together; other decks keep the default', () => {
    const { repo, study, addNew } = seed()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    const chem = repo.createDeck('Chem')
    expect(repo.setDeckLimits(bio.id, { newPerDay: 5, reviewsPerDay: null })).toMatchObject({ new_per_day: 5, reviews_per_day: null })
    addNew(bio.id, 10)
    addNew(cell.id, 10)
    addNew(chem.id, 40)
    const q = study.due([], undefined, UTC8)
    expect(q.filter((i) => i.card.deck_id !== chem.id)).toHaveLength(5)
    expect(q.filter((i) => i.card.deck_id === chem.id)).toHaveLength(30)
    // Studying the subdeck alone uses its own limit.
    expect(study.due([cell.id], undefined, UTC8)).toHaveLength(10)
    // Two selected decks: each gets its own allowance.
    expect(study.due([bio.id, chem.id], undefined, UTC8)).toHaveLength(35)
  })

  it('uses the configured defaults', () => {
    const repo = memoryRepo()
    const scheduler = new Scheduler(repo)
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    const study = new StudyService(repo, marking, scheduler, () => now, Math.random, () => ({ newPerDay: 3, reviewsPerDay: 300 }))
    const deck = repo.createDeck('Bio')
    for (let k = 0; k < 5; k++) {
      const c = repo.createCard(deck.id, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      scheduler.ensureScheduled(c.id, at('2026-11-23T03:00:00Z'))
    }
    expect(study.due([], undefined, UTC8)).toHaveLength(3)
    const s = new StudyStatsService(repo, () => now, () => ({ newPerDay: 3, reviewsPerDay: 300 })).stats([], UTC8)
    expect(s).toMatchObject({ toStudy: 3, heldBack: { new: 2, review: 0 } })
  })

  it('study ahead, ignoreLimits and exams are not limited; learning cards are always queued', () => {
    const { repo, scheduler, study, addNew, kinds } = seed()
    const deck = repo.createDeck('Bio')
    repo.setDeckLimits(deck.id, { newPerDay: 0, reviewsPerDay: 0 })
    const cards = addNew(deck.id, 40)
    // A card in review, due now, then forgotten: relearning, due within minutes.
    const lapsed = cards[0]
    scheduler.apply(lapsed.id, 4, 'manual', null, at('2026-11-01T00:00:00Z'))
    scheduler.apply(lapsed.id, 1, 'manual', null, at('2026-11-23T03:00:00Z'))
    expect(kinds(study.due([], undefined, UTC8))).toEqual({ new: 0, learning: 1, review: 0 })
    expect(study.due([], '2026-11-23', UTC8)).toHaveLength(40)
    expect(study.due([], undefined, UTC8, { ignoreLimits: true })).toHaveLength(40)
    const s = new StudyStatsService(repo, () => now).stats([], UTC8)
    expect(s).toMatchObject({ toStudy: 1, heldBack: { new: 39, review: 0 } })
    // Exams draw from every ready markable card, limits or not.
    for (let k = 0; k < 3; k++) {
      const m = repo.createMcqCard(deck.id, `mcq ${k}`, { options: ['yes', 'no'], correct: 0 })
      repo.setCardStatus(m.id, 'ready')
      scheduler.ensureScheduled(m.id, at('2026-11-23T03:00:00Z'))
    }
    expect(kinds(study.due([], undefined, UTC8))).toEqual({ new: 0, learning: 1, review: 0 })
    expect(repo.examCandidates(repo.studyDecks([]))).toHaveLength(3)
  })

  it('builds a queue over thousands of due cards with a fixed number of queries', () => {
    const { repo, scheduler, study } = seed()
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    repo.tx(() => {
      for (let k = 0; k < 3000; k++) {
        const c = repo.createCard(k % 2 ? bio.id : cell.id, `q${k}`, 'a')
        repo.setCardStatus(c.id, 'ready')
        scheduler.ensureScheduled(c.id, at('2026-11-23T03:00:00Z'))
        if (k < 40) scheduler.apply(c.id, 4, 'manual', null, at('2026-11-23T03:30:00Z'))
      }
    })
    const prepare = vi.spyOn(repo.db, 'prepare')
    const q = study.due([], undefined, UTC8)
    expect(q).toHaveLength(0) // 40 new cards already studied today in Bio's subtree exceed the default 30
    repo.setDeckLimits(bio.id, { newPerDay: 50, reviewsPerDay: null })
    prepare.mockClear()
    expect(study.due([], undefined, UTC8)).toHaveLength(10)
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(8)
    const plan = repo.db.prepare('EXPLAIN QUERY PLAN SELECT id FROM review_log WHERE reviewed_at >= ?').all('x') as { detail: string }[]
    expect(plan.map((p) => p.detail).join(' ')).toMatch(/review_log_reviewed_at/)
  })
})

describe('a rating changes only the rated card', () => {
  it('rating and undoing it leave every other card alone, buried or due', async () => {
    const { repo, card, study } = setup()
    const scheduler = new Scheduler(repo)
    // The same text the other way round, as a reverse card had: now just another standalone card.
    const other = repo.createCard(card.deck_id, card.answer, card.question, { status: 'ready' })
    scheduler.ensureScheduled(other.id)
    const buried = repo.createCard(card.deck_id, 'What do rate hikes do?', 'Slow inflation.', { status: 'ready' })
    scheduler.ensureScheduled(buried.id)
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString()
    repo.setBuried([buried.id], tomorrow)
    const otherBefore = repo.getCard(other.id)!
    const before = repo.getFsrsState(card.id)!

    const r = await study.submit(card.id, 'loans cost more so people buy less', 1000)
    if (r.kind !== 'marked') throw new Error()
    expect(r).not.toHaveProperty('buriedSiblings')
    expect(repo.getCard(other.id)).toEqual(otherBefore)
    expect(study.due([]).map((it) => it.card.id)).toEqual([other.id])

    study.undo(r.log!.id)
    expect(repo.getFsrsState(card.id)).toEqual(before)
    expect(repo.getCard(other.id)).toEqual(otherBefore)
    expect(repo.getCard(buried.id)!.buried_until).toBe(tomorrow)
    expect(study.due([]).map((it) => it.card.id).sort()).toEqual([card.id, other.id].sort())
  })

  it('has no sibling burying or one-card-per-note code left', async () => {
    const studyModule: Record<string, unknown> = await import('./study')
    expect(studyModule.onePerNote).toBeUndefined()
    const { repo } = setup()
    for (const m of ['dueSiblingIds', 'cardsBuriedBy', 'moveBuriedBy', 'noteSiblingIds', 'getNote', 'createNote']) expect(m in repo, m).toBe(false)
    const cols = (repo.db.prepare('PRAGMA table_info(cards)').all() as { name: string }[]).map((c) => c.name)
    expect(cols).not.toContain('buried_by_log')
    expect(cols).not.toContain('note_id')
  })
})

describe('StudyService reworded questions', () => {
  /** Deterministic pseudo-random numbers in [0, 1). */
  function seeded(seed = 11): () => number {
    let s = seed
    return () => {
      s = (s * 1103515245 + 12345) % 2 ** 31
      return s / 2 ** 31
    }
  }

  function variantSetup() {
    const repo = memoryRepo()
    const profile = repo.saveMarkerProfile('jev', 'fake-1', {
      mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
    })
    const marker = new KeywordMarker(rules)
    const asked: string[] = []
    const noul = marker.noul.bind(marker)
    marker.noul = async (state, checks) => {
      asked.push(state.question)
      return noul(state, checks)
    }
    const marking = new MarkingService(repo, () => marker, async () => profile)
    const scheduler = new Scheduler(repo)
    const study = new StudyService(repo, marking, scheduler, () => new Date(), seeded())
    const deck = repo.createDeck('d')
    const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
    const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
    repo.setActiveCheckSet(card.id, cs.id)
    repo.setCardStatus(card.id, 'ready')
    scheduler.ensureScheduled(card.id)
    const variant = (text: string) =>
      repo.insertVariant({ card_id: card.id, text, prompt_version: 'v', source_question: card.question, source_answer: card.answer })
    /** Rates the card once (so it is no longer new) and makes it due again. */
    const makeReview = () => {
      scheduler.apply(card.id, 3, 'manual', null, new Date(Date.now() - 20 * 86_400_000))
      const s = repo.getFsrsState(card.id)!
      repo.setFsrsState(card.id, s.state, new Date(Date.now() - 60_000).toISOString())
    }
    return { repo, card, study, marker, asked, variant, makeReview, deck }
  }

  it('asks a new card its original question on its first showing', () => {
    const { card, study, variant, deck } = variantSetup()
    variant('How do higher interest rates cool prices?')
    variant('What makes rate rises curb inflation?')
    for (let i = 0; i < 20; i++) {
      const [item] = study.due([deck.id])
      expect(item.card.id).toBe(card.id)
      expect(item.variant).toBeUndefined()
    }
  })

  it('a review card asks only the original or its fresh variant, and the mark records the question shown', async () => {
    const { repo, card, study, asked, variant, makeReview, deck } = variantSetup()
    const fresh = variant('How do higher interest rates cool prices?')
    const stale = variant('What makes rate rises curb inflation?')
    repo.setVariantStaleReason(stale.id, 'edited')
    makeReview()
    const shown = new Set<string>()
    for (let i = 0; i < 30; i++) {
      const [item] = study.due([deck.id])
      expect(item.variant?.id).not.toBe(stale.id)
      shown.add(item.variant?.text ?? item.card.question)
    }
    expect(shown).toEqual(new Set([card.question, fresh.text]))

    const r = await study.submit(card.id, 'loans cost more so people buy less', null, fresh.id)
    if (r.kind !== 'marked') throw new Error()
    expect(r.decision.verdict).toBe('correct')
    expect(r.mark.question_shown).toBe(fresh.text)
    expect(repo.getMark(r.mark.id)!.question_shown).toBe(fresh.text)
    expect(asked).toEqual([fresh.text])
  })

  it('the original question is recorded when no variant was shown', async () => {
    const { card, study, asked } = variantSetup()
    const r = await study.submit(card.id, 'loans cost more so people buy less')
    if (r.kind !== 'marked') throw new Error()
    expect(r.mark.question_shown).toBe(card.question)
    expect(asked).toEqual([card.question])
  })

  it('with "Use reworded questions" off, a review card always asks the original', () => {
    const { repo, card, study, variant, makeReview, deck } = variantSetup()
    variant('How do higher interest rates cool prices?')
    makeReview()
    repo.setUseVariants(card.id, false)
    for (let i = 0; i < 20; i++) expect(study.due([deck.id])[0].variant).toBeUndefined()
  })

  it('a variant that went stale after it was shown is still marked and recorded as shown', async () => {
    const { repo, card, study, asked, variant } = variantSetup()
    const v = variant('How do higher interest rates cool prices?')
    repo.setVariantStaleReason(v.id, 'edited while answering')
    const r = await study.submit(card.id, 'loans cost more so people buy less', null, v.id)
    if (r.kind !== 'marked') throw new Error()
    expect(r.mark.question_shown).toBe(v.text)
    expect(asked).toEqual([v.text])
  })

  it('a variant deleted before submit falls back to the card question; another card’s variant is refused', async () => {
    const { repo, card, study, variant, deck } = variantSetup()
    const v = variant('How do higher interest rates cool prices?')
    repo.deleteVariant(v.id)
    const r = await study.submit(card.id, 'loans cost more so people buy less', null, v.id)
    if (r.kind !== 'marked') throw new Error()
    expect(r.mark.question_shown).toBe(card.question)

    const other = repo.createCard(deck.id, 'Other?', 'Other.')
    const foreign = repo.insertVariant({ card_id: other.id, text: 'Another one?', prompt_version: 'v', source_question: 'Other?', source_answer: 'Other.' })
    await expect(study.submit(card.id, 'x', null, foreign.id)).rejects.toThrow(/another card/)
  })
})
