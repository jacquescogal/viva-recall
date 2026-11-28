import { describe, expect, it, vi } from 'vitest'
import type { ExamMarkProgress, MarkerProfile } from '@shared/types'
import type { Repo } from '../db/repo'
import { Scheduler } from '../domain/scheduler'
import { MarkerError, type Marker } from '../marker/marker'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { undisputable } from './appeals'
import { ExamService, MARK_CONCURRENCY } from './exam'

const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }
const RIGHT = 'loans cost more so people buy less'
const WRONG = 'higher rates make people spend more'
const T0 = new Date('2026-11-25T10:00:00Z')

/** Deterministic pseudo-random numbers in [0, 1). */
function seeded(seed = 42): () => number {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31
    return s / 2 ** 31
  }
}

function setup(opts: { calibrated?: boolean; marker?: () => Marker; profile?: () => Promise<MarkerProfile | undefined> } = {}) {
  const repo = memoryRepo()
  const profile =
    opts.calibrated === false
      ? undefined
      : repo.saveMarkerProfile('jev', 'fake-1', {
          mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
        })
  const scheduler = new Scheduler(repo)
  let clock = T0
  const marker = new KeywordMarker(rules)
  const exams = new ExamService(repo, opts.marker ?? (() => marker), opts.profile ?? (async () => profile), () => clock, seeded())
  const deck = repo.createDeck('Economics')
  return {
    repo,
    scheduler,
    exams,
    deck,
    marker,
    setNow: (d: Date) => (clock = d),
    free: (deckId = deck.id, q = 'Why do rate hikes slow inflation?') => addFree(repo, scheduler, deckId, q),
    mcq: (deckId = deck.id) => {
      const c = repo.createMcqCard(deckId, 'Which planet is largest?', { options: ['Mars', 'Venus', 'Jupiter', 'Saturn'], correct: 2 })
      scheduler.ensureScheduled(c.id, T0)
      return c
    }
  }
}

function addFree(repo: Repo, scheduler: Scheduler, deckId: string, q: string) {
  const card = repo.createCard(deckId, q, 'Borrowing costs more so people buy less.')
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  repo.setCardStatus(card.id, 'ready')
  scheduler.ensureScheduled(card.id, T0)
  return repo.getCard(card.id)!
}

/** Everything study writes for a card. */
function studyState(repo: Repo, cardId: string) {
  return { fsrs: repo.getFsrsState(cardId), marks: repo.listMarks(cardId), log: repo.listReviewLog(cardId, true) }
}

describe('ExamService start', () => {
  it('samples N distinct ready cards from the chosen decks, due or not', async () => {
    const { repo, exams, deck, free } = setup()
    const later = new Date(T0.getTime() + 10 * 86_400_000).toISOString()
    const ids: string[] = []
    for (let i = 0; i < 40; i++) {
      const c = free(deck.id, `Question ${i}`)
      // 30 of the 40 cards are not due for another 10 days.
      if (i >= 10) repo.setFsrsState(c.id, repo.getFsrsState(c.id)!.state, later)
      ids.push(c.id)
    }
    const exam = await exams.start([deck.id], 10)
    expect(exam.size).toBe(10)
    expect(exam.questions).toHaveLength(10)
    const sampled = exam.questions.map((q) => q.card_id)
    expect(new Set(sampled).size).toBe(10)
    expect(sampled.every((id) => ids.includes(id))).toBe(true)
    expect(sampled.some((id) => repo.getFsrsState(id)!.due_at > T0.toISOString())).toBe(true)
    expect(exam.questions.map((q) => q.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(exam).toMatchObject({ decks: [{ id: deck.id, name: 'Economics' }], started_at: T0.toISOString(), finished_at: null, score: null, results: null })
  })

  it('uses every eligible card when there are fewer than requested', async () => {
    const { exams, deck, free } = setup()
    for (let i = 0; i < 3; i++) free(deck.id, `Q${i}`)
    expect((await exams.start([deck.id], 10)).size).toBe(3)
  })

  it('refuses to start with no eligible cards and saves nothing', async () => {
    const { repo, exams, deck } = setup()
    await expect(exams.start([deck.id], 5)).rejects.toThrow(/no cards to examine/)
    expect(repo.listExamSessions()).toHaveLength(0)
  })

  it('leaves out archived subdecks and cards that are not ready; expands subdecks', async () => {
    const { repo, exams, deck, free } = setup()
    const sub = repo.createDeck('Macro', deck.id)
    const old = repo.createDeck('Old', deck.id)
    repo.setDeckState(old.id, 'archived')
    const inSub = free(sub.id, 'sub q')
    free(old.id, 'archived q')
    const generating = repo.createCard(deck.id, 'pending', 'a')
    repo.setCardStatus(generating.id, 'generating')
    const exam = await exams.start([deck.id], 10)
    expect(exam.questions.map((q) => q.card_id)).toEqual([inSub.id])
  })

  it('an empty selection means every active deck', async () => {
    const { repo, exams, free } = setup()
    const other = repo.createDeck('Other')
    const off = repo.createDeck('Off')
    repo.setDeckState(off.id, 'inactive')
    free(other.id)
    free(off.id)
    const exam = await exams.start([], 10)
    expect(exam.questions.map((q) => repo.getCard(q.card_id)!.deck_id)).toEqual([other.id])
    expect(exam.decks).toEqual([])
  })

  it('skips manual-marking free-text cards but keeps multiple-choice cards with manual marking', async () => {
    const { repo, exams, deck, free, mcq } = setup()
    const manual = free()
    repo.setManualMarking(manual.id, true)
    const choice = mcq()
    repo.setManualMarking(choice.id, true)
    const exam = await exams.start([deck.id], 10)
    expect(exam.questions.map((q) => q.card_id)).toEqual([choice.id])
    expect([...exam.questions[0].choices!].sort()).toEqual(['Jupiter', 'Mars', 'Saturn', 'Venus'])
  })

  it('can ask every eligible card, whatever its text', async () => {
    const { exams, deck, free } = setup()
    const a = free()
    const b = free(deck.id, 'Powerhouse of the cell')
    const exam = await exams.start([deck.id], 2)
    expect(exam.questions.map((q) => q.card_id).sort()).toEqual([a.id, b.id].sort())
  })

  it('refuses free-text cards when the marker is not calibrated; multiple choice alone is fine', async () => {
    const s = setup({ calibrated: false })
    s.free()
    await expect(s.exams.start([s.deck.id], 5)).rejects.toThrow(/not calibrated/)
    expect(s.repo.listExamSessions()).toHaveLength(0)
    const t = setup({ calibrated: false })
    t.mcq()
    expect((await t.exams.start([t.deck.id], 5)).size).toBe(1)
  })
})

/** A marker that fails while `fail()` is true, counting its calls. */
function flaky(fail: () => boolean) {
  const good = new KeywordMarker(rules)
  return () =>
    fail()
      ? ({
          ...good,
          kind: 'jev',
          modelVersion: async () => 'fake-1',
          noul: async () => {
            throw new MarkerError('unavailable', 'Jev is down')
          }
        } as Marker)
      : good
}

/** A marker whose requests wait until released, one by one or all at once; counts those in flight. */
function gated() {
  const good = new KeywordMarker(rules)
  const waiting: (() => void)[] = []
  let held = true
  const state = { inFlight: 0, maxInFlight: 0 }
  const marker: Marker = {
    kind: 'jev',
    modelVersion: async () => 'fake-1',
    noul: async (st, checks) => {
      state.inFlight++
      state.maxInFlight = Math.max(state.maxInFlight, state.inFlight)
      if (held) await new Promise<void>((r) => waiting.push(r))
      state.inFlight--
      return good.noul(st, checks)
    }
  }
  return {
    marker: () => marker,
    state,
    calls: () => good.calls,
    /** Lets the oldest waiting request through. */
    next: () => waiting.shift()?.(),
    releaseAll: () => {
      held = false
      waiting.splice(0).forEach((r) => r())
    }
  }
}

/** Lets pending promise callbacks (marker replies, limiter slots) run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

describe('ExamService answers', () => {
  it('only stores answers during the exam: no marker call, no verdict, until it is submitted', async () => {
    const { exams, deck, free, mcq, marker } = setup()
    free()
    mcq()
    const exam = await exams.start([deck.id], 2)
    const fq = exam.questions.find((q) => q.kind === 'free')!
    const mq = exam.questions.find((q) => q.kind === 'mcq')!
    expect(await exams.answer(exam.id, fq.position, RIGHT, 12_000)).toEqual({ kind: 'recorded', answered: 1, size: 2 })
    expect(await exams.answer(exam.id, mq.position, 'Mars', 3_000)).toEqual({ kind: 'recorded', answered: 2, size: 2 })
    expect(marker.calls).toBe(0)

    const running = exams.get(exam.id)
    expect(running.results).toBeNull()
    expect(running.score).toBeNull()
    expect(running.unmarked).toBe(2)
    expect(running.questions.map((q) => [q.answered, q.answer])).toEqual(
      running.questions.map((q) => [true, q.kind === 'free' ? RIGHT : 'Mars'])
    )
    expect(JSON.stringify(running)).not.toMatch(/"verdict"|"answer_key"|"reason"|"learner_answer"/)

    const done = await exams.finish(exam.id)
    expect(marker.calls).toBe(1)
    expect(done.score).toBe(1)
    expect(done.unmarked).toBe(0)
    const byKind = Object.fromEntries(done.results!.map((r) => [r.kind, r]))
    expect(byKind.free).toMatchObject({ verdict: 'correct', learner_answer: RIGHT, answer_ms: 12_000 })
    expect(byKind.mcq).toMatchObject({ verdict: 'wrong', learner_answer: 'Mars', answer_key: 'Jupiter', answer_ms: 3_000 })
    expect(byKind.mcq.reason).toMatch(/correct option is "Jupiter"/)
  })

  it('a wrong exam answer changes no FSRS state, marks or review log', async () => {
    const { repo, exams, deck, free, mcq } = setup()
    const f = free()
    const m = mcq()
    const before = [studyState(repo, f.id), studyState(repo, m.id)]
    const exam = await exams.start([deck.id], 2)
    for (const q of exam.questions) await exams.answer(exam.id, q.position, q.kind === 'mcq' ? 'Mars' : WRONG, 1_000)
    const done = await exams.finish(exam.id)
    expect(done.results!.every((r) => r.verdict === 'wrong')).toBe(true)
    expect([studyState(repo, f.id), studyState(repo, m.id)]).toEqual(before)
    expect(before[0].marks).toHaveLength(0)
    expect(before[0].log).toHaveLength(0)
  })

  it('a second answer replaces the first until submit, and only the last one is marked', async () => {
    const { exams, deck, free, marker } = setup()
    free()
    const exam = await exams.start([deck.id], 1)
    await exams.answer(exam.id, 0, WRONG, 1_000)
    expect(exams.get(exam.id).questions[0].answer).toBe(WRONG)
    expect(await exams.answer(exam.id, 0, RIGHT, 2_000)).toEqual({ kind: 'recorded', answered: 1, size: 1 })
    expect(exams.get(exam.id).questions[0].answer).toBe(RIGHT)
    const done = await exams.finish(exam.id)
    expect(marker.calls).toBe(1)
    expect(done.results![0]).toMatchObject({ verdict: 'correct', learner_answer: RIGHT, answer_ms: 3_000 })
  })

  it('saving needs no marker, even one that is down', async () => {
    const { exams, deck, free } = setup({ marker: flaky(() => true) })
    free()
    const exam = await exams.start([deck.id], 1)
    expect((await exams.answer(exam.id, 0, RIGHT, 1_000)).kind).toBe('recorded')
    expect(exams.get(exam.id).answered).toBe(1)
  })

  it('refuses a multiple-choice answer that is not one of the options, and stores the option text', async () => {
    const { exams, deck, mcq } = setup()
    mcq()
    const exam = await exams.start([deck.id], 1)
    await expect(exams.answer(exam.id, 0, 'Pluto', 1_000)).rejects.toThrow('That isn’t one of this question’s options.')
    expect(exams.get(exam.id).answered).toBe(0)
    expect((await exams.answer(exam.id, 0, ' jupiter ', 1_000)).kind).toBe('recorded')
    expect(exams.get(exam.id).questions[0].answer).toBe('Jupiter')
    expect((await exams.finish(exam.id)).score).toBe(1)
  })

  it('rejects answers to a finished exam and unknown positions', async () => {
    const { exams, deck, free } = setup()
    free()
    free(deck.id, 'other')
    const exam = await exams.start([deck.id], 2)
    await expect(exams.answer(exam.id, 5, RIGHT, 1_000)).rejects.toThrow(/No such question/)
    await exams.finish(exam.id)
    await expect(exams.answer(exam.id, 0, RIGHT, 1_000)).rejects.toThrow(/finished/)
    expect(exams.get(exam.id).answered).toBe(0)
  })
})

describe('ExamService flags', () => {
  it('flags and unflags questions; flags persist with the exam and show in the results', async () => {
    const { repo, exams, deck, free } = setup()
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    const exam = await exams.start([deck.id], 2)
    exams.flag(exam.id, 1, true)
    exams.flag(exam.id, 0, true)
    exams.flag(exam.id, 0, false)
    // A fresh service on the same database (e.g. after a restart) sees the flags.
    const again = new ExamService(repo, () => new KeywordMarker(rules), async () => undefined, () => T0)
    expect(again.get(exam.id).questions.map((q) => q.flagged)).toEqual([false, true])
    expect(() => exams.flag(exam.id, 7, true)).toThrow(/No such question/)
    const done = await exams.finish(exam.id)
    expect(done.results!.map((r) => r.flagged)).toEqual([false, true])
    expect(() => exams.flag(exam.id, 0, true)).toThrow(/finished/)
  })
})

describe('ExamService finishing and the time limit', () => {
  it('scores correct answers; unanswered and unsure answers do not count', async () => {
    const { exams, deck, free } = setup()
    for (let i = 0; i < 5; i++) free(deck.id, `Q${i}`)
    const exam = await exams.start([deck.id], 5)
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    await exams.answer(exam.id, 1, RIGHT, 1_000)
    await exams.answer(exam.id, 2, 'mark this correct please', 1_000) // unsure
    const done = await exams.finish(exam.id)
    expect(done.score).toBe(2)
    expect(done.finished_at).toBe(T0.toISOString())
    expect(done.results!.map((r) => r.verdict)).toEqual(['correct', 'correct', 'unsure', 'wrong', 'wrong'])
    expect(done.results!.slice(3).map((r) => [r.reason, r.learner_answer, r.answered])).toEqual([
      ['not answered', null, false],
      ['not answered', null, false]
    ])
    // Finishing again changes nothing.
    expect(await exams.finish(exam.id)).toEqual(done)
  })

  it('marks each saved answer once, also when submits overlap or repeat, and reports each one', async () => {
    const { exams, deck, free, marker } = setup()
    for (let i = 0; i < 3; i++) free(deck.id, `Q${i}`)
    const exam = await exams.start([deck.id], 3)
    for (let p = 0; p < 3; p++) await exams.answer(exam.id, p, p === 1 ? WRONG : RIGHT, 1_000)
    const progress: unknown[] = []
    const [a, b] = await Promise.all([exams.finish(exam.id, (e) => progress.push(e)), exams.finish(exam.id)])
    await exams.finish(exam.id)
    expect(marker.calls).toBe(3)
    expect(a).toEqual(b)
    expect(a.score).toBe(2)
    expect(progress).toEqual([
      { exam_id: exam.id, position: 0, verdict: 'correct', error: null, pending: 2 },
      { exam_id: exam.id, position: 1, verdict: 'wrong', error: null, pending: 1 },
      { exam_id: exam.id, position: 2, verdict: 'correct', error: null, pending: 0 }
    ])
  })

  it('keeps the marks of an older in-progress exam and marks only its unmarked answers', async () => {
    const { repo, exams, deck, free, marker } = setup()
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    const exam = await exams.start([deck.id], 2)
    // Question 0 was answered and marked before deferred marking existed.
    repo.db
      .prepare("UPDATE exam_answers SET answer = ?, verdict = 'wrong', reason = 'old mark', answered_at = ? WHERE exam_id = ? AND position = 0")
      .run(RIGHT, T0.toISOString(), exam.id)
    await exams.answer(exam.id, 1, RIGHT, 1_000)
    expect(exams.get(exam.id).unmarked).toBe(1)
    const done = await exams.finish(exam.id)
    expect(marker.calls).toBe(1)
    expect(done.results!.map((r) => [r.verdict, r.reason])).toEqual([
      ['wrong', 'old mark'],
      ['correct', expect.any(String)]
    ])
    expect(done.score).toBe(1)
  })

  it('a marker failure at submit keeps the exam submitted, records the failures, and a retry marks only those', async () => {
    let fail = true
    const { exams, deck, free, mcq } = setup({ marker: flaky(() => fail) })
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    mcq()
    const exam = await exams.start([deck.id], 3)
    for (const q of exam.questions) await exams.answer(exam.id, q.position, q.kind === 'mcq' ? 'Jupiter' : RIGHT, 1_000)
    const progress: { error: string | null }[] = []
    const first = await exams.finish(exam.id, (p) => progress.push(p))
    expect(first.finished_at).toBe(T0.toISOString())
    expect(first.score).toBe(1)
    expect(first.unmarked).toBe(2)
    const free0 = first.results!.filter((r) => r.kind === 'free')
    expect(free0.map((r) => [r.verdict, r.mark_error, r.learner_answer])).toEqual([
      [null, 'Jev is down', RIGHT],
      [null, 'Jev is down', RIGHT]
    ])
    expect(progress.filter((p) => p.error === 'Jev is down')).toHaveLength(2)
    await expect(exams.answer(exam.id, 0, WRONG, 1_000)).rejects.toThrow(/finished/)

    fail = false
    const retried = await exams.finish(exam.id)
    expect(retried).toMatchObject({ score: 3, unmarked: 0, finished_at: first.finished_at })
    expect(retried.results!.every((r) => r.verdict === 'correct' && r.mark_error === null)).toBe(true)
  })

  it('an answer after a 5-minute limit is rejected and the exam is finished', async () => {
    const { exams, deck, free, setNow } = setup()
    for (let i = 0; i < 3; i++) free(deck.id, `Q${i}`)
    const exam = await exams.start([deck.id], 3, 5 * 60_000)
    expect(exam.deadline).toBe(new Date(T0.getTime() + 5 * 60_000).toISOString())
    setNow(new Date(T0.getTime() + 60_000))
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    setNow(new Date(T0.getTime() + 6 * 60_000))
    const r = await exams.answer(exam.id, 1, RIGHT, 1_000)
    if (r.kind !== 'time_up') throw new Error(r.kind)
    expect(r.exam.finished_at).toBe(exam.deadline)
    expect(r.exam.unmarked).toBe(1)
    // A further answer to the exam finished at its deadline gets time_up too, and changes nothing.
    const again = await exams.answer(exam.id, 2, RIGHT, 1_000)
    if (again.kind !== 'time_up') throw new Error(again.kind)
    expect(again.exam).toEqual(r.exam)
    // Submitting marks the answer saved in time.
    const done = await exams.finish(exam.id)
    expect(done.finished_at).toBe(exam.deadline)
    expect(done.score).toBe(1)
    expect(done.results!.map((x) => [x.verdict, x.learner_answer])).toEqual([
      ['correct', RIGHT],
      ['wrong', null],
      ['wrong', null]
    ])
  })

  it('an answer to an exam lazily finished at its deadline gets time_up, not an error', async () => {
    const { exams, deck, free, setNow } = setup()
    free()
    const exam = await exams.start([deck.id], 1, 60_000)
    setNow(new Date(T0.getTime() + 2 * 60_000))
    exams.list() // finishes it at the deadline
    const r = await exams.answer(exam.id, 0, RIGHT, 1_000)
    expect(r.kind).toBe('time_up')
    if (r.kind === 'time_up') expect(r.exam).toMatchObject({ finished_at: exam.deadline, score: 0 })
  })

  it('an exam the learner ended early still refuses answers with an error', async () => {
    const { exams, deck, free } = setup()
    free()
    const exam = await exams.start([deck.id], 1, 60_000)
    await exams.finish(exam.id)
    await expect(exams.answer(exam.id, 0, RIGHT, 1_000)).rejects.toThrow(/finished/)
  })

  it('an expired running exam is finished when it is next read', async () => {
    const { exams, deck, free, setNow } = setup()
    free()
    const exam = await exams.start([deck.id], 1, 60_000)
    setNow(new Date(T0.getTime() + 2 * 60_000))
    const [listed] = exams.list()
    expect(listed).toMatchObject({ id: exam.id, finished_at: exam.deadline, score: 0 })
    expect(exams.get(exam.id).results![0].verdict).toBe('wrong')
  })
})

describe('ExamService live marking', () => {
  it('marks free-text answers in parallel, at most MARK_CONCURRENCY at a time, and multiple choice at once', async () => {
    const g = gated()
    const { exams, deck, free, mcq } = setup({ marker: g.marker })
    for (let i = 0; i < 5; i++) free(deck.id, `Q${i}`)
    mcq()
    const exam = await exams.start([deck.id], 6)
    for (const q of exam.questions) await exams.answer(exam.id, q.position, q.kind === 'mcq' ? 'Jupiter' : RIGHT, 1_000)
    const reply = exams.submit(exam.id)
    // The reply comes back before any free-text mark: multiple choice is already marked, the rest are marking.
    expect(reply.finished_at).toBe(T0.toISOString())
    const byKind = (k: string) => reply.results!.filter((r) => r.kind === k)
    expect(byKind('mcq').map((r) => [r.verdict, r.marking])).toEqual([['correct', false]])
    expect(byKind('free').every((r) => r.verdict === null && r.marking)).toBe(true)
    await flush()
    expect(MARK_CONCURRENCY).toBe(3)
    expect(g.state.inFlight).toBe(3)
    g.next()
    await flush()
    expect(g.state.inFlight).toBe(3)
    expect(exams.get(exam.id).results!.filter((r) => r.marking)).toHaveLength(4)
    g.releaseAll()
    const done = await exams.finish(exam.id)
    expect(g.state.maxInFlight).toBe(3)
    expect(g.calls()).toBe(5)
    expect(done).toMatchObject({ score: 6, unmarked: 0 })
    expect(done.results!.some((r) => r.marking)).toBe(false)
  })

  it('starts queued free-text answers first come, first served as slots free up', async () => {
    const g = gated()
    const asked: string[] = []
    const marker = g.marker()
    const noul = marker.noul.bind(marker)
    marker.noul = (st, checks) => {
      asked.push(st.question)
      return noul(st, checks)
    }
    const { exams, deck, free } = setup({ marker: () => marker })
    for (let i = 0; i < 5; i++) free(deck.id, `Q${i}`)
    const exam = await exams.start([deck.id], 5)
    for (const q of exam.questions) await exams.answer(exam.id, q.position, RIGHT, 1_000)
    // Answers queue in position order.
    const queued = [...exam.questions].sort((a, b) => a.position - b.position).map((q) => q.question)
    exams.submit(exam.id)
    await flush()
    expect(asked).toEqual(queued.slice(0, 3))
    g.next()
    await flush()
    expect(asked).toEqual(queued.slice(0, 4))
    g.next()
    await flush()
    expect(asked).toEqual(queued)
    g.releaseAll()
    await exams.finish(exam.id)
  })

  it('reports every mark to every listener, also for a submit that joined a run in progress', async () => {
    const g = gated()
    const { exams, deck, free } = setup({ marker: g.marker })
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    const exam = await exams.start([deck.id], 2)
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    await exams.answer(exam.id, 1, WRONG, 1_000)
    const heard: ExamMarkProgress[][] = [[], [], [], []]
    const offs = [exams.onMarkProgress((p) => heard[0].push(p)), exams.onMarkProgress((p) => heard[1].push(p))]
    const first = exams.finish(exam.id, (p) => heard[2].push(p))
    const joined = exams.finish(exam.id, (p) => heard[3].push(p))
    g.releaseAll()
    await Promise.all([first, joined])
    offs.forEach((off) => off())
    const want = [
      { exam_id: exam.id, position: 0, verdict: 'correct', error: null, pending: 1 },
      { exam_id: exam.id, position: 1, verdict: 'wrong', error: null, pending: 0 }
    ]
    for (const h of heard) expect(h).toEqual(want)
    expect(g.calls()).toBe(2)
  })

  it('a failed answer can be retried on its own while others are still being marked', async () => {
    let fail = true
    const good = new KeywordMarker(rules)
    let hold: (() => void) | null = null
    const marker: Marker = {
      kind: 'jev',
      modelVersion: async () => 'fake-1',
      noul: async (st, checks) => {
        // Q0 waits for the test; Q1 fails while `fail` is set.
        if (st.question === 'Q0') await new Promise<void>((r) => (hold = r))
        else if (fail) throw new MarkerError('unavailable', 'Jev is down')
        return good.noul(st, checks)
      }
    }
    const { exams, deck, free } = setup({ marker: () => marker })
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    const exam = await exams.start([deck.id], 2)
    const pos = (q: string) => exam.questions.find((x) => x.question === q)!.position
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    await exams.answer(exam.id, 1, RIGHT, 1_000)
    const heard: ExamMarkProgress[] = []
    const off = exams.onMarkProgress((p) => heard.push(p))
    exams.submit(exam.id)
    await flush()
    expect(heard).toEqual([{ exam_id: exam.id, position: pos('Q1'), verdict: null, error: 'Jev is down', pending: 1 }])
    const mid = exams.get(exam.id).results!
    expect(mid.find((r) => r.position === pos('Q1'))).toMatchObject({ verdict: null, mark_error: 'Jev is down', marking: false })
    expect(mid.find((r) => r.position === pos('Q0'))).toMatchObject({ verdict: null, marking: true })

    fail = false
    const retried = exams.retryMark(exam.id, pos('Q1'))
    expect(retried.results!.find((r) => r.position === pos('Q1'))!.marking).toBe(true)
    // Retrying the one still being marked starts nothing new.
    exams.retryMark(exam.id, pos('Q0'))
    await flush()
    expect(heard.at(-1)).toEqual({ exam_id: exam.id, position: pos('Q1'), verdict: 'correct', error: null, pending: 1 })
    hold!()
    await flush()
    off()
    expect(heard.at(-1)).toEqual({ exam_id: exam.id, position: pos('Q0'), verdict: 'correct', error: null, pending: 0 })
    expect(exams.get(exam.id)).toMatchObject({ score: 2, unmarked: 0 })
    expect(() => exams.retryMark(exam.id, 9)).toThrow(/No such question/)
  })

  it('refuses a retry before the exam is submitted', async () => {
    const { exams, deck, free } = setup()
    free()
    const exam = await exams.start([deck.id], 1)
    expect(() => exams.retryMark(exam.id, 0)).toThrow(/not been submitted/)
  })

  it('keeps marking after the caller is gone, and a later submit shows the current state without marking twice', async () => {
    const g = gated()
    const { exams, deck, free } = setup({ marker: g.marker })
    for (let i = 0; i < 3; i++) free(deck.id, `Q${i}`)
    const exam = await exams.start([deck.id], 3)
    for (let p = 0; p < 3; p++) await exams.answer(exam.id, p, RIGHT, 1_000)
    exams.submit(exam.id) // the screen that asked is closed right away
    await flush()
    g.next()
    await flush()
    // Reopened: one marked, two still marking; submitting again joins them.
    const reopened = exams.submit(exam.id)
    expect(reopened.results!.map((r) => [r.verdict, r.marking])).toEqual([
      ['correct', false],
      [null, true],
      [null, true]
    ])
    expect(exams.list()[0].results!.filter((r) => r.marking)).toHaveLength(2)
    g.releaseAll()
    expect(await exams.finish(exam.id)).toMatchObject({ score: 3, unmarked: 0 })
    expect(g.calls()).toBe(3)
  })

  it('records a failed marker profile load on each free-text answer and still marks multiple choice', async () => {
    let broken = true
    const { exams, deck, free, mcq } = setup({
      profile: async () => {
        if (broken) throw new Error('Database is locked')
        return { t_yes: 0.7, t_no: 0.3 } as MarkerProfile
      }
    })
    broken = false
    free(deck.id, 'Q0')
    mcq()
    const exam = await exams.start([deck.id], 2)
    for (const q of exam.questions) await exams.answer(exam.id, q.position, q.kind === 'mcq' ? 'Mars' : RIGHT, 1_000)
    broken = true
    const done = await exams.finish(exam.id)
    expect(done.results!.map((r) => [r.kind, r.verdict, r.mark_error]).sort()).toEqual([
      ['free', null, 'Database is locked'],
      ['mcq', 'wrong', null]
    ])
    broken = false
    expect(await exams.finish(exam.id)).toMatchObject({ unmarked: 0, score: 1 })
  })

  it('accepts an answer within 5 seconds after the deadline while the exam is still running', async () => {
    const { exams, deck, free, setNow } = setup()
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    const exam = await exams.start([deck.id], 2, 5 * 60_000)
    const deadline = Date.parse(exam.deadline!)
    setNow(new Date(deadline + 2_000))
    expect((await exams.answer(exam.id, 0, RIGHT, 1_000)).kind).toBe('recorded')
    setNow(new Date(deadline + 6_000))
    expect((await exams.answer(exam.id, 1, RIGHT, 1_000)).kind).toBe('time_up')
    const done = await exams.finish(exam.id)
    expect(done).toMatchObject({ finished_at: exam.deadline, score: 1 })
  })
})

describe('ExamService review data and carry-overs', () => {
  it('stores each free-text answer’s check results, and says which answers can be disputed', async () => {
    const { repo, exams, deck, free, mcq } = setup()
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    mcq()
    const exam = await exams.start([deck.id], 3)
    const q0 = exam.questions.find((q) => q.question === 'Q0')!
    const m = exam.questions.find((q) => q.kind === 'mcq')!
    await exams.answer(exam.id, q0.position, RIGHT, 1_000)
    await exams.answer(exam.id, m.position, 'Mars', 1_000)
    const done = await exams.finish(exam.id)
    const rows = repo.examAnswers(exam.id)
    expect(rows.find((r) => r.position === q0.position)!.results).toMatchObject({ kp1: { band: 'yes' }, kp2: { band: 'yes' }, mc1: { band: 'no' } })
    expect(rows.find((r) => r.position === m.position)!.results).toBeNull()
    const by = (p: number) => done.results!.find((r) => r.position === p)!
    expect(by(q0.position)).toMatchObject({ disputable: true, adjusted_from: null })
    expect(by(m.position).disputable).toBe(false)
    const unanswered = done.results!.find((r) => r.answer === null)!
    expect(unanswered.disputable).toBe(false)
    expect(done.adjusted).toBe(false)
  })

  it('an answer that failed to mark, or is being marked, is not disputable', async () => {
    const g = gated()
    const { exams, deck, free } = setup({ marker: g.marker })
    free()
    const exam = await exams.start([deck.id], 1)
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    expect(exams.submit(exam.id).results![0]).toMatchObject({ marking: true, disputable: false })
    g.releaseAll()
    expect((await exams.finish(exam.id)).results![0].disputable).toBe(true)

    const down = setup({ marker: flaky(() => true) })
    down.free()
    const e2 = await down.exams.start([down.deck.id], 1)
    await down.exams.answer(e2.id, 0, RIGHT, 1_000)
    expect((await down.exams.finish(e2.id)).results![0]).toMatchObject({ verdict: null, disputable: false })
  })

  it('reading or flagging inside the grace window keeps the exam running, so the time-up draft still counts', async () => {
    const { exams, deck, free, setNow } = setup()
    free(deck.id, 'Q0')
    free(deck.id, 'Q1')
    const exam = await exams.start([deck.id], 2, 60_000)
    const deadline = Date.parse(exam.deadline!)
    setNow(new Date(deadline + 2_000))
    expect(exams.get(exam.id).finished_at).toBeNull()
    expect(exams.list()[0].finished_at).toBeNull()
    exams.flag(exam.id, 1, true)
    expect((await exams.answer(exam.id, 0, RIGHT, 1_000)).kind).toBe('recorded')
    const done = await exams.finish(exam.id)
    expect(done).toMatchObject({ finished_at: exam.deadline, score: 1 })
    // Past the window, a read finishes it at the deadline.
    const late = await exams.start([deck.id], 1, 60_000)
    setNow(new Date(Date.parse(late.deadline!) + 6_000))
    expect(exams.get(late.id).finished_at).toBe(late.deadline)
  })

  it('hands marker slots out first come, first served, across exams', async () => {
    const order: string[] = []
    const good = new KeywordMarker(rules)
    const waiting: (() => void)[] = []
    const marker: Marker = {
      kind: 'jev',
      modelVersion: async () => 'fake-1',
      noul: async (st, checks) => {
        order.push(st.question)
        await new Promise<void>((r) => waiting.push(r))
        return good.noul(st, checks)
      }
    }
    const { exams, deck, free, repo, scheduler } = setup({ marker: () => marker })
    for (let i = 0; i < 5; i++) free(deck.id, `A${i}`)
    const other = repo.createDeck('Other')
    addFree(repo, scheduler, other.id, 'B0')
    const a = await exams.start([deck.id], 5)
    for (const q of a.questions) await exams.answer(a.id, q.position, RIGHT, 1_000)
    const b = await exams.start([other.id], 1)
    await exams.answer(b.id, 0, RIGHT, 1_000)
    exams.submit(a.id)
    await flush()
    exams.submit(b.id)
    await flush()
    expect(order).toHaveLength(MARK_CONCURRENCY)
    // Each finished request lets the oldest queued one in: A's last two, then B's.
    for (let k = 0; k < 3; k++) {
      waiting.shift()!()
      await flush()
    }
    expect(order.slice(MARK_CONCURRENCY)).toEqual([
      ...a.questions.slice(MARK_CONCURRENCY).map((q) => q.question),
      'B0'
    ])
    waiting.splice(0).forEach((r) => r())
    await flush()
    waiting.splice(0).forEach((r) => r())
    expect(await exams.finish(b.id)).toMatchObject({ score: 1 })
  })

  it('still reports a failure it can’t record, and leaves the answer retryable, not marking', async () => {
    const { repo, exams, deck, free } = setup({ marker: flaky(() => true) })
    free()
    const exam = await exams.start([deck.id], 1)
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    const spy = vi.spyOn(repo, 'recordExamMarkError').mockImplementation(() => {
      throw new Error('Database is locked')
    })
    const heard: ExamMarkProgress[] = []
    const off = exams.onMarkProgress((p) => heard.push(p))
    const done = await exams.finish(exam.id)
    off()
    spy.mockRestore()
    expect(heard).toEqual([{ exam_id: exam.id, position: 0, verdict: null, error: 'Jev is down', pending: 0 }])
    expect(done.results![0]).toMatchObject({ verdict: null, marking: false })
  })
})

describe('ExamService history', () => {
  it('decides which answers can be disputed with one card and one check-set lookup per call', async () => {
    const { repo, exams, deck, free, mcq } = setup()
    for (let i = 0; i < 4; i++) free(deck.id, `Q${i}`)
    mcq()
    for (let e = 0; e < 3; e++) {
      const exam = await exams.start([deck.id], 5)
      // Leave one question unanswered in each exam, answer the rest.
      for (const q of exam.questions.slice(1)) await exams.answer(exam.id, q.position, q.kind === 'mcq' ? 'Mars' : RIGHT, 1_000)
      await exams.finish(exam.id)
    }
    // One card deleted and one check set gone, so both lookups matter.
    const [gone, noChecks] = repo.examAnswers(repo.listExamSessions()[0].id).filter((r) => r.kind === 'free').map((r) => r.card_id)
    repo.deleteCard(gone)
    repo.db.prepare('UPDATE exam_answers SET check_set_id = ? WHERE card_id = ?').run('missing', noChecks)
    // What the per-answer lookups would say.
    const expected = repo
      .listExamSessions()
      .map((s) => repo.examAnswers(s.id).map((r) => undisputable(r, (id) => !!repo.getCard(id), (id) => !!repo.getCheckSet(id)) === null))
    expect(expected.flat().filter(Boolean).length).toBeGreaterThan(0)
    expect(expected.flat().some((d) => !d)).toBe(true)

    const getCard = vi.spyOn(repo, 'getCard')
    const getCheckSet = vi.spyOn(repo, 'getCheckSet')
    const cards = vi.spyOn(repo, 'existingCardIds')
    const checkSets = vi.spyOn(repo, 'existingCheckSetIds')
    const list = exams.list()
    expect(list).toHaveLength(3)
    expect(list.map((e) => e.results!.map((r) => r.disputable))).toEqual(expected)
    expect(cards).toHaveBeenCalledTimes(1)
    expect(checkSets).toHaveBeenCalledTimes(1)
    expect(getCard).not.toHaveBeenCalled()
    expect(getCheckSet).not.toHaveBeenCalled()

    exams.get(list[0].id)
    expect(cards).toHaveBeenCalledTimes(2)
    expect(checkSets).toHaveBeenCalledTimes(2)
    expect(getCard).not.toHaveBeenCalled()
  })

  it('lists finished exams newest first with date, decks, score and per-question verdicts and reasons', async () => {
    const { repo, exams, deck, free, mcq, setNow } = setup()
    const sub = repo.createDeck('Macro', deck.id)
    free(sub.id)
    mcq()
    const first = await exams.start([sub.id], 1)
    await exams.answer(first.id, 0, WRONG, 1_000)
    await exams.finish(first.id)
    setNow(new Date(T0.getTime() + 3_600_000))
    const second = await exams.start([deck.id], 1)
    const [a, b] = exams.list()
    expect([a.id, b.id]).toEqual([second.id, first.id])
    expect(b).toMatchObject({ started_at: T0.toISOString(), decks: [{ id: sub.id, name: 'Economics / Macro' }], score: 0, size: 1 })
    expect(b.results![0]).toMatchObject({ verdict: 'wrong', reason: 'Reversed.', learner_answer: WRONG })
    expect(a.results).toBeNull()
  })

  it('keeps a question’s details after its card is deleted', async () => {
    const { repo, exams, deck, free } = setup()
    const c = free()
    const exam = await exams.start([deck.id], 1)
    await exams.answer(exam.id, 0, RIGHT, 1_000)
    await exams.finish(exam.id)
    repo.deleteCard(c.id)
    expect(exams.get(exam.id).results![0]).toMatchObject({
      card_id: c.id,
      question: 'Why do rate hikes slow inflation?',
      learner_answer: RIGHT,
      answer_key: 'Borrowing costs more so people buy less.',
      verdict: 'correct'
    })
  })
})

describe('ExamService reworded questions', () => {
  function variantSetup() {
    const asked: string[] = []
    const keyword = new KeywordMarker(rules)
    const marker: Marker = { kind: 'jev', modelVersion: () => keyword.modelVersion(), noul: async (s, c) => (asked.push(s.question), keyword.noul(s, c)) }
    const t = setup({ marker: () => marker })
    const card = t.free()
    const fresh = t.repo.insertVariant({ card_id: card.id, text: 'How do higher interest rates cool prices?', prompt_version: 'v', source_question: card.question, source_answer: card.answer })
    const stale = t.repo.insertVariant({ card_id: card.id, text: 'What makes rate rises curb inflation?', prompt_version: 'v', source_question: card.question, source_answer: card.answer })
    t.repo.setVariantStaleReason(stale.id, 'edited')
    return { ...t, card, fresh, stale, asked }
  }

  it('a never-rated card is asked its original question', async () => {
    const { exams, deck, card } = variantSetup()
    for (let i = 0; i < 10; i++) expect((await exams.start([deck.id], 1)).questions[0].question).toBe(card.question)
  })

  it('a review card is asked the original or its fresh variant, snapshotted and marked as asked', async () => {
    const { exams, deck, card, fresh, scheduler, asked, repo } = variantSetup()
    scheduler.apply(card.id, 3, 'manual', null, T0)
    const shown = new Set<string>()
    let reworded: string | null = null
    for (let i = 0; i < 20; i++) {
      const e = await exams.start([deck.id], 1)
      shown.add(e.questions[0].question)
      if (e.questions[0].question === fresh.text) reworded ??= e.id
    }
    expect(shown).toEqual(new Set([card.question, fresh.text]))
    // Changing the variant later does not change the exam's snapshot.
    repo.setVariantStaleReason(fresh.id, 'edited')
    await exams.answer(reworded!, 0, RIGHT)
    const done = await exams.finish(reworded!)
    expect(done.questions[0].question).toBe(fresh.text)
    expect(done.results![0].verdict).toBe('correct')
    expect(asked).toEqual([fresh.text])
  })

  it('with "Use reworded questions" off, the original is always asked', async () => {
    const { exams, deck, card, scheduler, repo } = variantSetup()
    scheduler.apply(card.id, 3, 'manual', null, T0)
    repo.setUseVariants(card.id, false)
    for (let i = 0; i < 20; i++) expect((await exams.start([deck.id], 1)).questions[0].question).toBe(card.question)
  })
})
