import { afterEach, describe, expect, it, vi } from 'vitest'
import { FIX_UNFINISHED_REASON } from '@shared/types'
import { CHANNELS } from '@shared/ipc'
import type { CheckSet } from '@shared/checkSet'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { QUESTION_REWORK_KICKOFF, REPAIR_KICKOFF } from '../prompts/repair'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { FIX_TIMEOUT_MS, parseOptions, parseRewriteOptions, RepairService, reworkQuestionTurn } from './repair'
import type { AppContext } from '../context'
import { buildHandlers } from '../ipc'

const block = (options: object[]) => 'Here is the problem.\n```options\n' + JSON.stringify({ options }) + '\n```'
const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

function setup(llmOutputs: string[], markerRules: Record<string, string[]> = rules) {
  const repo = memoryRepo()
  const marker = new KeywordMarker(markerRules)
  const marking = new MarkingService(repo, () => marker, async () => undefined)
  const scheduler = new Scheduler(repo)
  const calls: { system: string; messages: { role: string; content: string }[] }[] = []
  const llm: LlmClient = {
    chat: async (messages, o) => {
      calls.push({ system: o.system, messages: [...messages] })
      return llmOutputs.shift() ?? 'ok'
    }
  }
  // Each change notification with the card's fixing marker at that moment.
  const changes: { id: string | null; fixing: string | null | undefined }[] = []
  const onChange = (id: string | null) => changes.push({ id, fixing: id ? repo.getCard(id)?.fixing : undefined })
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 1, onChange })
  const cards = new CardService(repo, queue, marking, scheduler, onChange)
  const repair = new RepairService(repo, () => llm, cards, queue, marking, onChange)
  // A restart: a new service on the same database.
  const restart = () => new RepairService(repo, () => llm, cards, queue, marking, onChange)
  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  repo.replaceSeededBank(card.id, sampleCheckSet().test_answers.map((t) => ({ answer: t.answer, expected: t.expected })))
  repo.setCardStatus(card.id, 'needs_attention', 'An incomplete answer left the marker unsure (marker unsure on mc1)')
  return { repo, card, repair, calls, queue, marker, changes, restart, cards, llm, marking }
}

/** Lets pending promise callbacks run; only setTimeout is faked in the fix-expiry tests. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r))
}

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function drain(repo: ReturnType<typeof memoryRepo>, cardId: string) {
  for (let i = 0; i < 100; i++) {
    const s = repo.getCard(cardId)!.status
    if (s !== 'queued' && s !== 'generating') return s
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('queue did not drain')
}

describe('parseOptions', () => {
  it('keeps valid options and reports invalid ones', () => {
    const r = parseOptions(
      block([
        { label: 'Manual', explanation: 'x', action: 'manual_marking' },
        { label: 'Fix', explanation: 'x', action: 'correct_answer' }, // missing new_answer
        { label: 'Checks', explanation: 'x', action: 'edit_checks', check_set: { key_points: [] } }
      ]),
      true
    )
    expect(r.options!.map((o) => o.action)).toEqual(['manual_marking'])
    expect(r.errors).toHaveLength(2)
  })

  it('rejects check-based options when the card has no check set', () => {
    const r = parseOptions(block([{ label: 'Keep', explanation: 'x', action: 'keep_answer' }]), false)
    expect(r.options).toBeNull()
  })
})

describe('RepairService', () => {
  it('opens with the assistant speaking first, with the card and failure in context', async () => {
    const { repo, card, repair, calls } = setup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const cs = repo.activeCheckSet(card.id)!
    repo.setMarkability(cs.id, false, {
      passed: false,
      entries: [
        {
          entry: { answer: 'loans cost more', expected: 'wrong', source: 'seeded' },
          decision: { verdict: 'unsure', subtype: 'unsure_checks', reason: 'marker unsure on mc1', bands: {}, missing: [] },
          results: { mc1: { p: 0.5, band: 'unsure' } },
          agrees: false
        }
      ]
    })
    const s = await repair.open(card.id)
    expect(s.transcript[0].content).toBe(REPAIR_KICKOFF)
    expect(s.transcript[1].role).toBe('assistant')
    expect(s.options).toHaveLength(1)
    expect(calls[0].system).toContain('Why it is flagged: An incomplete answer left the marker unsure')
    expect(calls[0].system).toContain('mc1=0.50(unsure)')
    expect(calls[0].system).toContain('← FAILED')
  })

  it('reopening returns the same session', async () => {
    const { card, repair } = setup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const a = await repair.open(card.id)
    const b = await repair.open(card.id)
    expect(b.id).toBe(a.id)
  })

  it('asks the agent to correct invalid options', async () => {
    const { card, repair, calls } = setup([
      block([{ label: 'Fix', explanation: 'x', action: 'correct_answer' }]),
      block([{ label: 'Fix', explanation: 'x', action: 'correct_answer', new_answer: 'Corrected.' }])
    ])
    const s = await repair.open(card.id)
    expect(calls).toHaveLength(2)
    expect(s.options![0].new_answer).toBe('Corrected.')
  })

  it('manual_marking resolves the card', async () => {
    const { repo, card, repair } = setup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('applied')
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', manual_marking: true })
    expect(repo.getRepairSession(s.id)!.applied_action).toBe('manual_marking')
  })

  it('correct_answer updates the answer and queues regeneration', async () => {
    const { repo, card, repair } = setup([block([{ label: 'Fix', explanation: 'x', action: 'correct_answer', new_answer: 'Loans cost more, so people buy less.' }])])
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(repo.getCard(card.id)!.answer).toBe('Loans cost more, so people buy less.')
    expect(['queued', 'generating']).toContain(repo.getCard(card.id)!.status)
  })

  it('edit_checks replaces a bad test answer, retests and makes the card ready', async () => {
    const better: CheckSet = { ...sampleCheckSet() }
    better.test_answers = better.test_answers.map((t) => (t.category === 'incomplete' ? { ...t, answer: 'borrowing will cost more' } : t))
    const { repo, card, repair } = setup([block([{ label: 'Replace the confusing test answer', explanation: 'x', action: 'edit_checks', check_set: better }])])
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('applied')
    const active = repo.activeCheckSet(card.id)!
    expect(active).toMatchObject({ version: 2, author: 'user', fix_type: 'repair:edit_checks', markability_passed: true })
    expect(repo.listBank(card.id).filter((b) => b.source === 'seeded').map((b) => b.answer)).toContain('borrowing will cost more')
    expect(active.markability!.entries).toHaveLength(3)
    expect(repo.getCard(card.id)!.status).toBe('ready')
  })

  it('edit_checks is blocked when it flips one of the learner’s own settled answers', async () => {
    const loose: CheckSet = { ...sampleCheckSet(), rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }], min_groups: 1 } }
    const { repo, card, repair } = setup([block([{ label: 'Loosen', explanation: 'x', action: 'edit_checks', check_set: loose }])])
    repo.addBankEntry(card.id, 'loans cost more', 'wrong', 'user')
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('blocked')
    expect(repo.activeCheckSet(card.id)!.version).toBe(1)
    const forced = await repair.apply(s.id, 0, { applyAnyway: true })
    expect(forced.status).toBe('applied')
    expect(repo.activeCheckSet(card.id)!.saved_anyway).toBe(true)
  })

  it('keep_answer clears accuracy warnings and retests', async () => {
    const { repo, card, repair } = setup([block([{ label: 'Keep my answer', explanation: 'x', action: 'keep_answer' }])])
    const flagged = repo.insertCheckSet({
      card_id: card.id,
      parent_id: null,
      author: 'generator',
      json: { ...sampleCheckSet(), accuracy_warnings: ['This looks wrong.'] }
    })
    repo.setActiveCheckSet(card.id, flagged.id)
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(repo.activeCheckSet(card.id)!.json.accuracy_warnings).toEqual([])
    expect(repo.getCard(card.id)!.status).toBe('ready')
  })
})

describe('fixing marker', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  const opt = (action: string, extra: object = {}) => block([{ label: 'Fix it', explanation: 'x', action, ...extra }])

  it('correct_answer marks the card as fixing with the apply, and a good result clears it', async () => {
    const { repo, card, repair, changes } = setup([opt('correct_answer', { new_answer: 'Loans cost more, so people buy less.' }), JSON.stringify(sampleCheckSet())])
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status === 'applied' && r.card).toMatchObject({ fixing: 'fixing', status: expect.stringMatching(/queued|generating/) })
    expect(changes.some((c) => c.id === card.id && c.fixing === 'fixing')).toBe(true)
    expect(await drain(repo, card.id)).toBe('ready')
    expect(repo.getCard(card.id)).toMatchObject({ fixing: null, fixing_since: null })
    expect(changes.at(-1)).toEqual({ id: card.id, fixing: null })
    repair.stopFixWatch()
  })

  it('regenerate is marked as regenerating; a result needing attention clears it with the new reason', async () => {
    const warned = { ...sampleCheckSet(), quality_warnings: ['vague'] }
    const { repo, card, repair } = setup([opt('regenerate'), JSON.stringify(warned)])
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(repo.getCard(card.id)!.fixing).toBe('regenerating')
    expect(await drain(repo, card.id)).toBe('needs_attention')
    expect(repo.getCard(card.id)).toMatchObject({ fixing: null, status_reason: 'Question may be hard to mark: vague' })
    repair.stopFixWatch()
  })

  it('a generation failure during a fix ends as needs attention with "Fix didn\'t finish"', async () => {
    const { repo, card, repair } = setup([opt('regenerate')]) // the generator then answers "ok", which is invalid
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(await drain(repo, card.id)).toBe('needs_attention')
    const c = repo.getCard(card.id)!
    expect(c.fixing).toBeNull()
    expect(c.status_reason).toMatch(new RegExp(`^${FIX_UNFINISHED_REASON}: Generator output was invalid`))
    repair.stopFixWatch()
  })

  it('keep_answer is marked as fixing while the retest runs', async () => {
    const { repo, card, repair, changes } = setup([opt('keep_answer')])
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(changes.some((c) => c.id === card.id && c.fixing === 'fixing')).toBe(true)
    expect(r.status === 'applied' && r.card.fixing).toBeNull()
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', fixing: null })
  })

  it('a retest that cannot run ends the fix as needs attention and the apply fails', async () => {
    const { repo, card, repair, marker } = setup([opt('keep_answer')])
    const s = await repair.open(card.id)
    marker.noul = async () => {
      throw new Error('marker down')
    }
    await expect(repair.apply(s.id, 0)).rejects.toThrow(/marker down/)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', fixing: null })
    expect(repo.getCard(card.id)!.status_reason).toMatch(new RegExp(`^${FIX_UNFINISHED_REASON}: Markability test could not run`))
  })

  it('manual_marking and a blocked edit_checks apply set no marker', async () => {
    const loose: CheckSet = { ...sampleCheckSet(), rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }], min_groups: 1 } }
    const { repo, card, repair, changes } = setup([block([
      { label: 'Loosen', explanation: 'x', action: 'edit_checks', check_set: loose },
      { label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }
    ])])
    repo.addBankEntry(card.id, 'loans cost more', 'wrong', 'user')
    const s = await repair.open(card.id)
    expect((await repair.apply(s.id, 0)).status).toBe('blocked')
    expect(repo.getCard(card.id)!.fixing).toBeNull()
    await repair.apply(s.id, 1)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', fixing: null })
    expect(changes.every((c) => !c.fixing)).toBe(true)
  })

  it('a fix with no result after the timeout expires: needs attention, pending generation dropped', async () => {
    vi.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const { repo, card, repair, queue, changes } = setup([opt('regenerate')])
    const s = await repair.open(card.id)
    queue.stop() // the job never runs
    await repair.apply(s.id, 0)
    vi.advanceTimersByTime(FIX_TIMEOUT_MS - 1000)
    expect(repo.getCard(card.id)!.fixing).toBe('regenerating')
    vi.advanceTimersByTime(1000)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: null })
    expect(repo.nextQueuedJobs(10)).toEqual([])
    expect(changes.at(-1)).toEqual({ id: card.id, fixing: null })
  })

  it('on startup, fixes older than the timeout expire and recent ones are watched until they fall due', async () => {
    vi.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const { repo, card, repair, queue, restart, calls } = setup([opt('regenerate')])
    const other = repo.createCard(card.deck_id, 'Second?', 'Yes.')
    repo.setCardStatus(other.id, 'needs_attention', 'x')
    const s = await repair.open(card.id)
    queue.stop()
    await repair.apply(s.id, 0)
    repair.stopFixWatch() // the app closes
    vi.setSystemTime(new Date('2026-03-01T10:04:00.000Z'))
    repo.setFixing(other.id, 'fixing')
    vi.setSystemTime(new Date('2026-03-01T10:06:00.000Z'))
    const after = restart()
    after.startFixWatch()
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: null })
    expect(repo.getCard(other.id)!.fixing).toBe('fixing')
    vi.advanceTimersByTime(3 * 60_000 - 1)
    expect(repo.getCard(other.id)!.fixing).toBe('fixing')
    vi.advanceTimersByTime(1)
    expect(repo.getCard(other.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: null })
    expect(calls).toHaveLength(1)
  })

  for (const action of ['keep_answer', 'edit_checks'] as const) {
    it(`a ${action} retest that never finishes expires after the timeout`, async () => {
      vi.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      const { repo, card, repair, marker, changes } = setup([opt(action, action === 'edit_checks' ? { check_set: sampleCheckSet() } : {})])
      const s = await repair.open(card.id)
      marker.noul = () => new Promise(() => {}) // the markability test hangs
      void repair.apply(s.id, 0)
      await flush()
      expect(repo.getCard(card.id)!.fixing).toBe('fixing')
      vi.advanceTimersByTime(FIX_TIMEOUT_MS)
      expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: null })
      expect(changes.at(-1)).toEqual({ id: card.id, fixing: null })
      repair.stopFixWatch()
    })
  }

  /** A regenerate fix whose generator call waits on `first`; later generator calls never answer. */
  async function regenerating() {
    vi.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const env = setup([])
    const first = deferred<string>()
    let generations = 0
    env.llm.chat = async (_messages, o) => {
      if (!o.json) return opt('regenerate')
      return generations++ ? new Promise<string>(() => {}) : first.promise
    }
    const s = await env.repair.open(env.card.id)
    await env.repair.apply(s.id, 0)
    await flush()
    expect(env.repo.getCard(env.card.id)!.status).toBe('generating')
    vi.advanceTimersByTime(FIX_TIMEOUT_MS)
    expect(env.repo.getCard(env.card.id)).toMatchObject({ status_reason: FIX_UNFINISHED_REASON, fixing: null })
    return { ...env, first }
  }

  it('an expired regenerate fix whose generation later fails keeps "Fix didn\'t finish"', async () => {
    const { repo, card, repair, first } = await regenerating()
    first.reject(new Error('LLM exploded'))
    await flush()
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: null })
    const job = repo.db.prepare('SELECT status, error FROM generation_jobs WHERE card_id = ?').get(card.id)
    expect(job).toEqual({ status: 'failed', error: FIX_UNFINISHED_REASON })
    repair.stopFixWatch()
  })

  it('an expired fix whose old generation succeeds after a re-apply leaves the new fix alone', async () => {
    const { repo, card, repair, first } = await regenerating()
    const active = repo.getCard(card.id)!.active_check_set_id
    vi.advanceTimersByTime(1000)
    const again = await repair.open(card.id)
    await repair.apply(again.id, 0)
    const since = repo.getCard(card.id)!.fixing_since
    first.resolve(JSON.stringify(sampleCheckSet()))
    await flush()
    expect(repo.getCard(card.id)).toMatchObject({ fixing: 'regenerating', fixing_since: since, active_check_set_id: active })
    expect(repo.listCheckSets(card.id)).toHaveLength(1)
    repair.stopFixWatch()
  })

  it('an expired fix whose markability test finishes late keeps "Fix didn\'t finish"', async () => {
    vi.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const { repo, card, repair, marker } = setup([opt('regenerate'), JSON.stringify(sampleCheckSet())])
    const test = deferred<void>()
    const noul = marker.noul.bind(marker)
    marker.noul = async (...args) => {
      await test.promise
      return noul(...args)
    }
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    await flush()
    vi.advanceTimersByTime(FIX_TIMEOUT_MS)
    test.resolve()
    await flush()
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: null })
    repair.stopFixWatch()
  })

  /** A keep_answer fix whose first retest hangs until the test settles it, expires, and is re-applied. */
  async function reappliedRetest() {
    vi.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const env = setup([opt('keep_answer'), opt('keep_answer')])
    const real = await env.marking.markability(env.card.question, env.repo.activeCheckSet(env.card.id)!.json)
    const runs: ReturnType<typeof deferred<typeof real>>[] = []
    env.marking.markability = () => {
      const d = deferred<typeof real>()
      runs.push(d)
      return d.promise
    }
    const s = await env.repair.open(env.card.id)
    const old = env.repair.apply(s.id, 0)
    old.catch(() => {})
    await flush()
    vi.advanceTimersByTime(FIX_TIMEOUT_MS)
    expect(env.repo.getCard(env.card.id)).toMatchObject({ status_reason: FIX_UNFINISHED_REASON, fixing: null })
    vi.advanceTimersByTime(1000)
    void env.repair.apply(s.id, 0) // the session is still open: the first apply never finished
    await flush()
    const since = env.repo.getCard(env.card.id)!.fixing_since
    expect(since).not.toBeNull()
    expect(runs).toHaveLength(2)
    return { ...env, old, first: runs[0], real, since }
  }

  it('an expired retest that passes after the fix is re-applied keeps the new marker', async () => {
    const { repo, card, repair, first, real, since } = await reappliedRetest()
    first.resolve(real)
    await flush()
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: 'fixing', fixing_since: since })
    repair.stopFixWatch()
  })

  it('an expired retest that fails after the fix is re-applied leaves the card alone', async () => {
    const { repo, card, repair, first, old, since } = await reappliedRetest()
    first.reject(new Error('marker down'))
    await expect(old).rejects.toThrow(/marker down/)
    await flush()
    expect(repo.getCard(card.id)).toMatchObject({ status: 'needs_attention', status_reason: FIX_UNFINISHED_REASON, fixing: 'fixing', fixing_since: since })
    repair.stopFixWatch()
  })

  it('duplicating a card being fixed queues the copy with no reason or marker; the source is unchanged', () => {
    const { repo, card, cards, queue } = setup([])
    queue.stop() // keep the copy's job queued
    repo.setFixing(card.id, 'fixing')
    const before = repo.getCard(card.id)!
    const copy = cards.duplicate(card.id, card.deck_id)
    expect(copy).toMatchObject({ status: 'queued', status_reason: null, fixing: null, fixing_since: null })
    expect(repo.nextQueuedJobs(10).map((j) => j.card_id)).toEqual([copy.id])
    expect(repo.getCard(card.id)).toEqual(before)
  })

  it('queued and generating keep the marker; any result status clears it', () => {
    const { repo, card } = setup([])
    repo.setFixing(card.id, 'fixing')
    repo.setCardStatus(card.id, 'queued')
    repo.setCardStatus(card.id, 'generating')
    expect(repo.getCard(card.id)!.fixing).toBe('fixing')
    for (const status of ['ready', 'needs_attention', 'failed'] as const) {
      repo.setFixing(card.id, 'fixing')
      repo.setCardStatus(card.id, status)
      expect(repo.getCard(card.id)).toMatchObject({ status, fixing: null, fixing_since: null })
    }
  })
})

describe('question rework chat', () => {
  const draft = { question: 'When did it end?', answer: null, wrong: ['1918'], reason: 'It is not clear which war the question means.' }
  const rewrite = { label: 'Name the war', explanation: 'Says which war.', action: 'rewrite_question', new_question: 'When did the Cold War end?' }

  const scripted = (outputs: string[]) => {
    const calls: { system: string; messages: { role: string; content: string }[] }[] = []
    const llm: LlmClient = {
      chat: async (messages, o) => {
        calls.push({ system: o.system, messages: [...messages] })
        return outputs.shift() ?? 'ok'
      }
    }
    return { llm, calls }
  }

  it('keeps only rewrite_question options and drops new_answer', () => {
    const r = parseRewriteOptions(block([{ ...rewrite, new_answer: '1991' }, { label: 'Manual', explanation: 'x', action: 'manual_marking' }]))
    expect(r.options).toEqual([{ label: 'Name the war', explanation: 'Says which war.', action: 'rewrite_question', new_question: 'When did the Cold War end?' }])
    expect(r.errors).toEqual(['"Manual": only rewrite_question options can be offered here, not manual_marking'])
  })

  it('starts without a user message, with the question, options and reason as context', async () => {
    const { llm, calls } = scripted([block([rewrite])])
    const turn = await reworkQuestionTurn(llm, draft, [])
    expect(calls).toHaveLength(1)
    expect(calls[0].messages).toEqual([{ role: 'user', content: QUESTION_REWORK_KICKOFF }])
    expect(calls[0].system).toContain('<question>When did it end?</question>')
    expect(calls[0].system).toContain('<option>1918</option>')
    expect(calls[0].system).toContain('It is not clear which war the question means.')
    expect(calls[0].system).toContain('Answer: (not written yet)')
    expect(turn.transcript.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(turn.options?.[0].new_question).toBe('When did the Cold War end?')
  })

  it('sends the whole conversation on a follow-up', async () => {
    const { llm, calls } = scripted([block([rewrite])])
    const prior = [
      { role: 'user' as const, content: QUESTION_REWORK_KICKOFF },
      { role: 'assistant' as const, content: 'Which war do you mean?' },
      { role: 'user' as const, content: "it's about the Cold War" }
    ]
    const turn = await reworkQuestionTurn(llm, draft, prior)
    expect(calls[0].messages).toEqual(prior)
    expect(turn.transcript).toHaveLength(4)
    expect(turn.options).toHaveLength(1)
  })

  it('asks the assistant to correct non-rewrite options, at most twice', async () => {
    const bad = block([{ label: 'Manual', explanation: 'x', action: 'manual_marking' }])
    const fixed = scripted([block([rewrite, { label: 'Manual', explanation: 'x', action: 'manual_marking' }]), block([rewrite])])
    const t1 = await reworkQuestionTurn(fixed.llm, draft, [])
    expect(fixed.calls).toHaveLength(2)
    expect(fixed.calls[1].messages.at(-1)!.content).toMatch(/only rewrite_question options/)
    expect(t1.options).toHaveLength(1)

    const stuck = scripted([bad, bad, bad, bad])
    const t2 = await reworkQuestionTurn(stuck.llm, draft, [])
    expect(stuck.calls).toHaveLength(3)
    expect(t2.options).toBeNull()
    expect(t2.transcript.at(-1)!.role).toBe('assistant')
  })

  it('bounds the IPC payload and refuses a blank question', () => {
    const ch = CHANNELS['repair:reworkQuestion']
    expect(ch.safeParse([draft, []]).success).toBe(true)
    expect(ch.safeParse([{ ...draft, question: '  ' }, []]).success).toBe(false)
    expect(ch.safeParse([draft, Array.from({ length: 41 }, () => ({ role: 'user', content: 'x' }))]).success).toBe(false)
  })

  it('refuses a transcript that does not end with the user', async () => {
    const { llm } = scripted([])
    await expect(reworkQuestionTurn(llm, draft, [{ role: 'assistant', content: 'hi' }])).rejects.toThrow()
  })

  it('runs on the appeal agent over IPC and stores nothing', async () => {
    const repo = memoryRepo()
    const deck = repo.createDeck('History')
    const appeal = scripted([block([rewrite])])
    const generator = scripted([])
    const ctx = { repo, llm: (agent: string) => (agent === 'appeal' ? appeal.llm : generator.llm) } as unknown as AppContext
    const turn = await buildHandlers(ctx, () => undefined)['repair:reworkQuestion'](draft, [])
    expect(turn.options?.[0].new_question).toBe('When did the Cold War end?')
    expect(appeal.calls).toHaveLength(1)
    expect(generator.calls).toHaveLength(0)
    expect(repo.listCards(deck.id)).toHaveLength(0)
  })
})

describe('cloze cards', () => {
  const passage = 'The price of one apple at FairPrice is {{c1::$5}}'
  const clarified = 'The price I recorded for one apple at FairPrice was {{c1::$5}}'
  const oldWarning = 'Question may be hard to mark: the question doesn’t say which type of apple or when the price applied'

  /** The setup card as card c1 of a cloze note, flagged by a quality warning from the old generator prompt. */
  function clozeSetup(llmOutputs: string[], text = passage) {
    // The checks are the sample set whatever the card's text, so the sample rules mark its test answers.
    const r = setup(llmOutputs)
    const note = r.repo.createNote('cloze', { text, extra: 'From my shopping notes' })
    r.repo.setCardNote(r.card.id, note.id, 1)
    r.repo.updateCardText(r.card.id, 'The price of one apple at FairPrice is […]', '$5')
    const flagged = r.repo.insertCheckSet({
      card_id: r.card.id,
      parent_id: null,
      author: 'generator',
      json: { ...sampleCheckSet(), quality_warnings: ['the question doesn’t say which type of apple or when the price applied'] }
    })
    r.repo.setActiveCheckSet(r.card.id, flagged.id)
    r.repo.setCardStatus(r.card.id, 'needs_attention', oldWarning)
    return { ...r, note }
  }
  const rewrite = (new_passage: string, extra: object = {}) => ({ label: 'Clarify the passage', explanation: 'x', action: 'rewrite_question', new_passage, ...extra })

  it('the context names the cloze card and shows its whole passage, extra and the cloze quality rule', async () => {
    const { card, repair, calls } = clozeSetup([block([{ label: 'Regenerate', explanation: 'x', action: 'regenerate' }])])
    await repair.open(card.id)
    expect(calls[0].system).toContain('Note: a cloze card.')
    expect(calls[0].system).toContain(`<passage>${passage}</passage>`)
    expect(calls[0].system).toContain('<extra>From my shopping notes</extra>')
    expect(calls[0].system).toContain("a fix to either changes the passage, which all of the note's cards share")
    expect(calls[0].system).toContain('A specific fact the learner recorded (a price, date, name or number) counts as one clear fill-in')
    expect(calls[0].system).toContain('new_passage')
  })

  it('the reported case: a passage rewrite applies through the note and the card regenerates to ready', async () => {
    const { repo, card, repair, cards, note } = clozeSetup([block([rewrite(clarified)]), JSON.stringify(sampleCheckSet())])
    const s = await repair.open(card.id)
    expect(s.options![0]).toMatchObject({ action: 'rewrite_question', new_passage: clarified })
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('applied')
    expect(r.status === 'applied' && r.card).toMatchObject({ fixing: 'fixing', status: expect.stringMatching(/queued|generating/) })
    expect(cards.getNote(note.id)!.fields).toEqual({ text: clarified, extra: 'From my shopping notes' })
    expect(repo.getCard(card.id)).toMatchObject({ question: 'The price I recorded for one apple at FairPrice was […]', answer: '$5' })
    expect(await drain(repo, card.id)).toBe('ready')
    expect(repo.activeCheckSet(card.id)!.json.quality_warnings).toEqual([])
    expect(repo.getCard(card.id)).toMatchObject({ fixing: null, status_reason: null })
    expect(repo.getRepairSession(s.id)!.applied_action).toBe('rewrite_question')
    repair.stopFixWatch()
  })

  it('correct_answer with a passage that changes the hidden text regenerates the card with the new answer', async () => {
    const { repo, card, repair } = clozeSetup([block([{ label: 'Fix the price', explanation: 'x', action: 'correct_answer', new_passage: 'The price of one apple at FairPrice is {{c1::$4}}' }])])
    const s = await repair.open(card.id)
    await repair.apply(s.id, 0)
    expect(repo.getCard(card.id)!.answer).toBe('$4')
    expect(['queued', 'generating']).toContain(repo.getCard(card.id)!.status)
    repair.stopFixWatch()
  })

  it('asks the assistant to correct a cloze option without a valid passage, or one that would delete a card', async () => {
    const { repo, card, repair, calls, note } = clozeSetup(
      [
        block([
          { label: 'Old style', explanation: 'x', action: 'rewrite_question', new_question: 'Clearer?' },
          rewrite('No gaps any more'),
          rewrite('Only {{c1::$5}} now')
        ]),
        block([rewrite('The price I recorded for {{c2::one apple}} was {{c1::$5}}')])
      ],
      'The price of {{c2::one apple}} is {{c1::$5}}'
    )
    repo.createCard(card.deck_id, 'The price of […] is $5', 'one apple', { note: { id: note.id, ord: 2 } })
    const s = await repair.open(card.id)
    expect(calls).toHaveLength(2)
    const feedback = calls[1].messages.at(-1)!.content
    expect(feedback).toContain('on a cloze card rewrite_question needs new_passage')
    expect(feedback).toContain('new_passage is not a valid cloze passage')
    expect(feedback).toContain('removing one would delete cards')
    expect(s.options).toHaveLength(1)
    expect(s.options![0].new_passage).toBe('The price I recorded for {{c2::one apple}} was {{c1::$5}}')
  })

  it('regenerate and manual marking still work on a cloze card', async () => {
    const regen = clozeSetup([block([{ label: 'Regenerate', explanation: 'x', action: 'regenerate' }]), JSON.stringify(sampleCheckSet())])
    const s = await regen.repair.open(regen.card.id)
    await regen.repair.apply(s.id, 0)
    expect(await drain(regen.repo, regen.card.id)).toBe('ready')
    regen.repair.stopFixWatch()

    const manual = clozeSetup([block([{ label: 'Mark it myself', explanation: 'x', action: 'manual_marking' }])])
    const m = await manual.repair.open(manual.card.id)
    await manual.repair.apply(m.id, 0)
    expect(manual.repo.getCard(manual.card.id)).toMatchObject({ status: 'ready', manual_marking: true })
  })

  it('other cards drop a new_passage and name their note kind', async () => {
    const { card, repair, calls } = setup([block([{ label: 'Reword', explanation: 'x', action: 'rewrite_question', new_question: 'Why do rate rises slow inflation?', new_passage: '{{c1::x}}' }])])
    const s = await repair.open(card.id)
    expect(s.options![0].new_passage).toBeUndefined()
    expect(calls[0].system).toContain('Note: none (a standalone card).')
    expect(calls[0].system).not.toContain('<passage>')
  })

  it('rewrite_question on a reverse card updates its note and sibling and regenerates', async () => {
    const { repo, card, repair, cards } = setup([block([{ label: 'Reword', explanation: 'x', action: 'rewrite_question', new_question: 'How do rate hikes slow inflation?' }])])
    const note = repo.createNote('reverse', { front: card.question, back: card.answer })
    repo.setCardNote(card.id, note.id, 0)
    const sibling = repo.createCard(card.deck_id, card.answer, card.question, { note: { id: note.id, ord: 1 } })
    const s = await repair.open(card.id)
    const r = await repair.apply(s.id, 0)
    expect(r.status).toBe('applied')
    expect(cards.getNote(note.id)!.fields).toEqual({ front: 'How do rate hikes slow inflation?', back: card.answer })
    expect(repo.getCard(card.id)!.question).toBe('How do rate hikes slow inflation?')
    expect(repo.getCard(sibling.id)!.answer).toBe('How do rate hikes slow inflation?')
    expect(['queued', 'generating']).toContain(repo.getCard(card.id)!.status)
    repair.stopFixWatch()
  })
})
