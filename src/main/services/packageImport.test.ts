import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isLeech } from '@shared/leech'
import { DEFAULT_FSRS_SETTINGS } from '@shared/types'
import { mediaRefs } from '@shared/richText'
import { replayHistory } from '../domain/replay'
import { Scheduler } from '../domain/scheduler'
import { buildPackagePlan } from '../import/package/plan'
import { preparePackageImport } from '../import/package/prepare'
import { readPackage } from '../import/package/readPackage'
import { PackageSession } from '../import/package/session'
import { PackageError } from '../import/package/types'
import { BASIC, writeLegacyPackage, type LegacyPackage } from '../import/package/testing/legacyPackage'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo } from '../testing/helpers'
import { CardService, PACKAGE_CHANGED } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { MediaService } from './media'
import { COMMIT_RUNNING, PackageImportService } from './packageImport'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7, 7])
const DAY = 86_400_000

// Most tests here start a package worker and a collection reader process, which took over 5 s under several suites
// at once, so vitest's 5 s default would time a test out for the machine's load. What a test says about time it
// asserts itself; this is only a guard against a hang.
vi.setConfig({ testTimeout: 60_000 })

let work: string
let temp: string
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'vr-pkg-import-'))
  temp = mkdtempSync(join(work, 'tmp-'))
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

function setup() {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marking = new MarkingService(repo, () => new KeywordMarker({}), async () => undefined)
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => ({ chat: async () => '{}' }), concurrency: () => 1, onChange: () => undefined })
  const enqueued: string[] = []
  vi.spyOn(queue, 'enqueueMany').mockImplementation((ids: string[]) => void enqueued.push(...ids))
  const cards = new CardService(repo, queue, marking, scheduler)
  const media = new MediaService(repo, join(work, 'media'))
  const fsrs = { ...DEFAULT_FSRS_SETTINGS }
  const service = new PackageImportService({ repo, cards, media, fsrs: () => fsrs, session: { tempDir: temp } })
  return { repo, scheduler, cards, media, service, enqueued, fsrs }
}

const count = (repo: ReturnType<typeof memoryRepo>, table: string): number => (repo.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n

const now = Date.now()
/** Card 11 was last answered long ago (due now); card 12 was answered Good an hour ago (not due); card 13 has none. */
const sample = (): LegacyPackage => ({
  notes: [
    { id: 1, fields: ['What is ATP?', 'Energy <img src="atp.png">'], tags: 'ch4' },
    { id: 2, fields: ['What is DNA?', 'Genetic material'] },
    { id: 3, fields: ['What is RNA?', 'A nucleic acid'] }
  ],
  cards: [
    { id: 11, noteId: 1, type: 2, queue: 2 },
    { id: 12, noteId: 2, type: 2, queue: -1 },
    { id: 21, noteId: 2, ord: 1 },
    { id: 13, noteId: 3 }
  ],
  reviews: [
    { id: now - 400 * DAY, cardId: 11, ease: 1, type: 0, time: 8000 },
    { id: now - 399 * DAY, cardId: 11, ease: 3, type: 0 },
    { id: now - 398 * DAY, cardId: 11, ease: 3, type: 1 },
    { id: now - 2 * DAY, cardId: 12, ease: 3, type: 0 },
    { id: now - 3_600_000, cardId: 12, ease: 3, type: 1 },
    { id: now - 3_000_000, cardId: 12, ease: 0, type: 4 },
    { id: now - 3_500_000, cardId: 21, ease: 1, type: 1 }
  ],
  media: { 'atp.png': PNG }
})

describe('PackageImportService', () => {
  it('opens a package off the main thread, re-plans with a swapped mapping and commits with history', async () => {
    const { repo, service, media, scheduler } = setup()
    const opened = await service.open(writeLegacyPackage(work, sample()))
    expect(opened.fileName).toBe('deck.apkg')
    expect(opened.plan).toMatchObject({ toImport: 3, suspended: 1, newDecks: ['Bio', 'Bio / Cells'], history: { cards: 2, reviews: 6 } })
    expect('cards' in opened.plan).toBe(false)
    const swapped = await service.preview({ mappings: { [BASIC]: { question: 1, answer: 0 } } })
    expect(swapped.sample[1]).toMatchObject({ question: 'Genetic material', answer: 'What is DNA?' })
    expect(repo.listDecks()).toEqual([])

    const res = await service.commit({}, { history: true, mode: 'manual' })
    expect(res).toMatchObject({ imported: 3, duplicates: 0, suspended: 1, reviews: 5, reviewsDropped: 0, images: 1 })
    const bio = repo.listDecks().find((d) => d.name === 'Bio')!
    const cells = repo.listDecks().find((d) => d.name === 'Cells')!
    expect(cells.parent_id).toBe(bio.id)
    const cards = repo.listCards(cells.id)
    expect(cards).toHaveLength(3)
    expect(cards.every((c) => c.status === 'ready' && c.manual_marking && c.kind === 'free')).toBe(true)
    const atp = cards.find((c) => c.question === 'What is ATP?')!
    const dna = cards.find((c) => c.question === 'What is DNA?')!
    const rna = cards.find((c) => c.question === 'What is RNA?')!
    expect(atp.tags).toEqual(['ch4'])
    expect(dna.suspended).toBe('user')
    const [hash] = mediaRefs(atp.answer)
    expect(media.has(hash)).toBe(true)
    expect(readFileSync(media.path(hash)!)).toEqual(Buffer.from(PNG))

    // History: imported entries without marks, schedule = the replay's final state.
    const log = repo.listReviewLog(atp.id)
    expect(log.map((l) => [l.source, l.mark_id, l.rating])).toEqual([
      ['imported', null, 1],
      ['imported', null, 3],
      ['imported', null, 3]
    ])
    expect(log[0].answer_ms).toBe(8000)
    const contents = await readPackage(writeLegacyPackage(work, sample(), 'again.apkg'), {}, { tempDir: temp })
    const expected = replayHistory(contents.reviews.filter((r) => r.cardId === 11), DEFAULT_FSRS_SETTINGS, 2)
    expect(repo.getFsrsState(atp.id)).toEqual({ state: expected.final, due_at: expected.final!.due })
    for (let i = 1; i < log.length; i++) expect(log[i].state_before).toEqual(log[i - 1].state_after)
    expect(repo.listReviewLog(dna.id)).toHaveLength(2)
    expect(repo.listReviewLog(rna.id)).toEqual([])
    expect((repo.getFsrsState(rna.id)!.state as { state: number }).state).toBe(0)

    // Due or not due by that history (the suspended card is never due).
    repo.setSuspended([dna.id], null)
    const due = repo.dueCards([cells.id], new Date().toISOString()).map((d) => d.card.id)
    expect(due).toContain(atp.id)
    expect(due).toContain(rna.id)
    expect(due).not.toContain(dna.id)

    // Imported entries count in statistics but can't be undone or overridden.
    expect(repo.countedReviews([cells.id], new Date(now - 30 * DAY).toISOString()).map((l) => l.card_id)).toEqual([dna.id, dna.id])
    const last = log[2]
    expect(() => scheduler.undo(last.id)).toThrow(/Imported review history can’t be undone/)
    expect(() => scheduler.override(last.id, 4)).toThrow(/can’t be changed/)
    expect(repo.listReviewLog(atp.id)).toEqual(log)
    service.close()
  }, 30_000)

  it('imports new cards with no review log when history is off, and queues generation in generate mode', async () => {
    const { repo, service, enqueued } = setup()
    await service.open(writeLegacyPackage(work, sample()))
    const res = await service.commit({}, { history: false, mode: 'generate' })
    expect(res).toMatchObject({ imported: 3, reviews: 0 })
    expect(count(repo, 'review_log')).toBe(0)
    const all = repo.listCards()
    expect(all.every((c) => c.status === 'queued' && !c.manual_marking)).toBe(true)
    expect(all.every((c) => !repo.getFsrsState(c.id))).toBe(true)
    expect(enqueued.sort()).toEqual(all.map((c) => c.id).sort())
    service.close()
  }, 30_000)

  it('leaves nothing but unreferenced images when the transaction fails partway', async () => {
    const { repo, service, media } = setup()
    const pkg = sample()
    pkg.notes.push({ id: 4, fields: ['What is ADP?', 'Less energy'], tags: 'ch4' })
    pkg.cards.push({ id: 14, noteId: 4 })
    await service.open(writeLegacyPackage(work, pkg))
    const real = repo.insertImportedCard.bind(repo)
    let calls = 0
    vi.spyOn(repo, 'insertImportedCard').mockImplementation((...args) => {
      if (++calls === 3) throw new Error('disk on fire')
      return real(...args)
    })
    await expect(service.commit({}, { history: true, mode: 'manual' })).rejects.toThrow('disk on fire')
    expect(calls).toBe(3)
    for (const table of ['decks', 'cards', 'card_tags', 'review_log', 'fsrs_cards']) expect(count(repo, table), table).toBe(0)
    const stored = repo.listMedia()
    expect(stored).toHaveLength(1)
    expect(media.referencedHashes().size).toBe(0)
    expect(media.sweep(new Date(Date.now() + 25 * 3_600_000)).rows).toEqual([stored[0].hash])
    service.close()
  }, 30_000)

  it('refuses the import, storing nothing, when a planned image changed since it was checked', async () => {
    const { repo, service } = setup()
    const path = writeLegacyPackage(work, sample())
    await service.open(path)
    const changed = PNG.slice()
    changed[changed.length - 1] = 8
    writeFileSync(path, readFileSync(writeLegacyPackage(work, { ...sample(), media: { 'atp.png': changed } }, 'changed.apkg')))
    await expect(service.commit({}, { history: true, mode: 'manual' })).rejects.toMatchObject({ code: 'damaged', message: expect.stringMatching(/no longer matches/) })
    expect(count(repo, 'cards')).toBe(0)
    expect(count(repo, 'decks')).toBe(0)
    service.close()
  }, 30_000)

  it('cancels an open while the collection is read, stopping the worker and the reader', async () => {
    const { cards, repo } = setup()
    const script = join(work, 'hang.js')
    writeFileSync(script, 'setInterval(() => {}, 1000)\n')
    const pids: number[] = []
    const threads: { start?: number; exit?: number } = {}
    const svc = new PackageImportService({
      repo,
      cards,
      media: { add: () => '', has: () => false },
      fsrs: () => DEFAULT_FSRS_SETTINGS,
      session: {
        tempDir: temp,
        onReader: (pid) => {
          if (pid !== null) {
            pids.push(pid)
            setTimeout(() => svc.cancel(), 100)
          }
        },
        onWorker: { start: (id) => (threads.start = id), exit: (id) => (threads.exit = id) }
      }
    })
    const saved = process.env.VR_COLLECTION_READER
    process.env.VR_COLLECTION_READER = script
    let err: unknown
    try {
      err = await svc.open(writeLegacyPackage(work, sample())).catch((e: unknown) => e)
    } finally {
      process.env.VR_COLLECTION_READER = saved
    }
    expect(err).toMatchObject({ code: 'cancelled' })
    expect(pids).toHaveLength(1)
    await vi.waitFor(() => expect(threads.exit).toBe(threads.start), { timeout: 5000 })
    await vi.waitFor(() => expect(alive(pids[0])).toBe(false), { timeout: 5000 })
    expect(svc.isOpen).toBe(false)
    await expect(svc.preview({})).rejects.toMatchObject({ code: 'cancelled' })
    expect(count(repo, 'cards')).toBe(0)
  }, 30_000)

  /** A service whose workers are counted: started minus exited is how many are running. */
  function counted() {
    const base = setup()
    const workers = { started: 0, exited: 0 }
    const service = new PackageImportService({
      repo: base.repo,
      cards: base.cards,
      media: base.media,
      fsrs: () => base.fsrs,
      session: { tempDir: temp, onWorker: { start: () => workers.started++, exit: () => workers.exited++ } }
    })
    return { ...base, service, workers, running: () => workers.started - workers.exited }
  }

  it('stops a superseded open, so two quick opens leave one worker', async () => {
    const { service, workers, running } = counted()
    const path = writeLegacyPackage(work, sample())
    const [first, second] = await Promise.allSettled([service.open(path), service.open(path)])
    expect(first).toMatchObject({ status: 'rejected', reason: { code: 'cancelled' } })
    expect(second).toMatchObject({ status: 'fulfilled', value: { plan: { toImport: 3 } } })
    expect(workers.started).toBe(2)
    await vi.waitFor(() => expect(running()).toBe(1), { timeout: 5000 })
    expect(service.isOpen).toBe(true)
    await expect(service.preview({})).resolves.toMatchObject({ toImport: 3 })
    service.close()
    await vi.waitFor(() => expect(running()).toBe(0), { timeout: 5000 })
  }, 30_000)

  it('stops a superseded open that already reads its plan', async () => {
    const { service, running } = counted()
    const path = writeLegacyPackage(work, sample())
    const first = service.open(path).catch((e: unknown) => e)
    // Let the first open's session start before the second open supersedes it.
    await vi.waitFor(() => expect(running()).toBe(1))
    const second = await service.open(path)
    expect(await first).toMatchObject({ code: 'cancelled' })
    expect(second.plan.toImport).toBe(3)
    await vi.waitFor(() => expect(running()).toBe(1), { timeout: 5000 })
    service.close()
  }, 30_000)

  it('closes the package after a successful commit, stopping its worker', async () => {
    const { service, running } = counted()
    await service.open(writeLegacyPackage(work, sample()))
    expect(running()).toBe(1)
    await service.commit({}, { history: true, mode: 'manual' })
    expect(service.isOpen).toBe(false)
    await vi.waitFor(() => expect(running()).toBe(0), { timeout: 5000 })
    await expect(service.preview({})).rejects.toMatchObject({ code: 'cancelled' })
  }, 30_000)

  it('keeps the package open after a failed commit', async () => {
    const { service, repo } = counted()
    await service.open(writeLegacyPackage(work, sample()))
    vi.spyOn(repo, 'insertImportedCard').mockImplementation(() => {
      throw new Error('disk on fire')
    })
    await expect(service.commit({}, { history: false, mode: 'manual' })).rejects.toThrow('disk on fire')
    expect(service.isOpen).toBe(true)
    service.close()
  }, 30_000)

  it('refuses an open while a commit runs, and the commit completes with its package worker', async () => {
    const { service, repo, running } = counted()
    const path = writeLegacyPackage(work, sample())
    await service.open(path)
    // Hold the commit between its prepare and its image reads, as when the user leaves and comes back mid-commit.
    let release: () => void = () => undefined
    const gate = new Promise<void>((r) => (release = r))
    const real = PackageSession.prototype.prepare
    const spy = vi.spyOn(PackageSession.prototype, 'prepare').mockImplementation(async function (this: PackageSession, ...args) {
      const prepared = await real.apply(this, args)
      await gate
      return prepared
    })
    const preview = vi.spyOn(PackageSession.prototype, 'previewImage')
    try {
      const committing = service.commit({}, { history: true, mode: 'manual', cancelToken: 'mine' })
      await vi.waitFor(() => expect(spy).toHaveBeenCalled())
      expect(() => service.assertCanOpen()).toThrow(COMMIT_RUNNING)
      await expect(service.open(path)).rejects.toMatchObject({ code: 'busy', message: COMMIT_RUNNING })
      // Another panel's cancel (a remounted one whose open was refused, or a stale one) and close leave it alone.
      service.cancel()
      service.cancel('not-mine')
      service.close()
      // A preview image read could pass its time limit and close the package: none is started.
      expect(await service.image('ab'.repeat(32))).toBeNull()
      expect(preview).not.toHaveBeenCalled()
      expect(running()).toBe(1)
      expect(service.isOpen).toBe(true)
      release()
      await expect(committing).resolves.toMatchObject({ imported: 3, images: 1 })
      expect(repo.listCards()).toHaveLength(3)
    } finally {
      spy.mockRestore()
      preview.mockRestore()
    }
    // Once the commit is over, opening works again.
    expect(() => service.assertCanOpen()).not.toThrow()
    await expect(service.open(path)).resolves.toMatchObject({ plan: { toImport: 0 } })
    service.close()
    await vi.waitFor(() => expect(running()).toBe(0), { timeout: 5000 })
  }, 30_000)

  it('stops a commit before its transaction only for a cancel with the token its request brought', async () => {
    const { service, repo } = setup()
    await service.open(writeLegacyPackage(work, sample()))
    let release: () => void = () => undefined
    const gate = new Promise<void>((r) => (release = r))
    const real = PackageSession.prototype.prepare
    const spy = vi.spyOn(PackageSession.prototype, 'prepare').mockImplementation(async function (this: PackageSession, ...args) {
      const prepared = await real.apply(this, args)
      await gate
      return prepared
    })
    try {
      const committing = service.commit({}, { history: true, mode: 'manual', cancelToken: 'mine' }).catch((e: unknown) => e)
      await vi.waitFor(() => expect(spy).toHaveBeenCalled())
      service.cancel('mine')
      release()
      expect(await committing).toMatchObject({ code: 'cancelled' })
      expect(count(repo, 'cards')).toBe(0)
      expect(service.isOpen).toBe(false)
    } finally {
      spy.mockRestore()
    }
  }, 30_000)

  it('ignores a question key the worker could forge, computing each duplicate check itself', async () => {
    const { repo, cards } = setup()
    const contents = await readPackage(writeLegacyPackage(work, sample()), {}, { tempDir: temp })
    const deck = repo.createDeck('Target')
    const plan = buildPackagePlan(contents, { fallbackDeckId: deck.id }, { decks: [deck], questions: [] }, new Map())
    plan.cards.forEach((c) => {
      c.deckId = deck.id
      delete c.newDeck
    })
    const p = preparePackageImport(plan, { fsrs: DEFAULT_FSRS_SETTINGS, retentions: { [deck.id]: null }, history: false })
    repo.createCard(deck.id, 'What is DNA?', 'x')
    // A compromised worker sending its own keys, each unlike any stored question's.
    // Guards against ever trusting a worker-supplied duplicate key again: main must compute it from the question.
    p.cards.forEach((c, i) => Object.assign(c, { questionKey: `forged-${i}` }))
    const res = cards.importPackage(p, { mode: 'manual', history: false, fsrs: DEFAULT_FSRS_SETTINGS })
    expect(res).toMatchObject({ imported: 2, duplicates: 1 })
    expect(repo.listCards(deck.id).filter((c) => c.question === 'What is DNA?')).toHaveLength(1)
  }, 30_000)

  it('gives an imported card the lapses of its history, which count toward leech status', async () => {
    const { service, repo } = setup()
    const lapses = 3
    const at = (day: number) => now - (100 - day) * DAY
    const reviews = [{ id: at(0), cardId: 11, ease: 4, type: 0 }]
    for (let i = 0; i < lapses; i++) {
      // Forgotten in review (Again), then relearnt.
      reviews.push({ id: at(10 + i * 10), cardId: 11, ease: 1, type: 1 }, { id: at(11 + i * 10), cardId: 11, ease: 3, type: 2 })
    }
    await service.open(writeLegacyPackage(work, { notes: [{ id: 1, fields: ['What is ATP?', 'Energy currency'] }], cards: [{ id: 11, noteId: 1, type: 2, queue: 2 }], reviews }))
    await service.commit({}, { history: true, mode: 'manual' })
    const [card] = repo.listCards()
    expect(card.lapses).toBe(lapses)
    expect(isLeech(card, lapses)).toBe(true)
    expect(isLeech(card, lapses + 1)).toBe(false)
  }, 30_000)

  it('gives a sample image from the open package as a data: URL without storing it, or the store URL once stored', async () => {
    const { service, media, repo } = setup()
    const opened = await service.open(writeLegacyPackage(work, sample()))
    const [hash] = mediaRefs(opened.plan.sample.find((s) => s.question === 'What is ATP?')!.answer)
    expect(await service.image(hash)).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`)
    expect(media.has(hash)).toBe(false)
    expect(repo.listMedia()).toEqual([])
    expect(await service.image('0'.repeat(64))).toBeNull()
    expect(media.add(PNG)).toBe(hash)
    expect(await service.image(hash)).toBe(`vr-media://m/${hash}`)
    service.close()
    expect(await service.image('1'.repeat(64))).toBeNull()
  }, 30_000)

  it('rejects a sample image read that passes its time limit as cancelled, the package then closed', async () => {
    const { service, media } = setup()
    const opened = await service.open(writeLegacyPackage(work, sample()))
    // A read that passes its limit: the session stops the worker (closed) and rejects as too slow.
    const spy = vi.spyOn(PackageSession.prototype, 'previewImage').mockImplementation(function (this: PackageSession) {
      this.close()
      return Promise.reject(new PackageError('unsupported', 'This deck package (.apkg) takes too long to prepare for import.'))
    })
    try {
      const [hash] = mediaRefs(opened.plan.sample[0].answer)
      await expect(service.image(hash)).rejects.toMatchObject({ code: 'cancelled', message: expect.stringMatching(/takes too long/) })
      expect(service.isOpen).toBe(false)
      expect(media.has(hash)).toBe(false)
    } finally {
      spy.mockRestore()
    }
  }, 30_000)

  it('gives no sample image when the package no longer has it as checked', async () => {
    const { service } = setup()
    const path = writeLegacyPackage(work, sample())
    const opened = await service.open(path)
    const [hash] = mediaRefs(opened.plan.sample[0].answer)
    const changed = PNG.slice()
    changed[changed.length - 1] = 8
    writeFileSync(path, readFileSync(writeLegacyPackage(work, { ...sample(), media: { 'atp.png': changed } }, 'changed.apkg')))
    expect(await service.image(hash)).toBeNull()
    service.close()
  }, 30_000)
})

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe('PackageSession', () => {
  it('rejects planning that outlasts its time limit and stops the worker, the main thread staying free', async () => {
    const notes = Array.from({ length: 20_000 }, (_, i) => ({ id: i + 1, fields: [`Question ${i} <b>bold</b> ${'x'.repeat(200)}`, `Answer ${i}`] }))
    const pkg = { notes, cards: notes.map((n) => ({ id: 100_000 + n.id, noteId: n.id })) }
    const session = await PackageSession.open(writeLegacyPackage(work, pkg), { tempDir: temp })
    let ticks = 0
    const tick = setInterval(() => ticks++, 5)
    const started = Date.now()
    const err = await session.plan({}, { decks: [], questions: [] }, { timeoutMs: 20 }).catch((e: unknown) => e)
    clearInterval(tick)
    expect(err).toMatchObject({ code: 'unsupported', message: expect.stringMatching(/takes too long to prepare/) })
    expect(Date.now() - started).toBeLessThan(1000)
    expect(ticks).toBeGreaterThan(0)
    await session.whenExited()
    expect(session.closed).toBe(true)
  }, 60_000)

  it('rejects an open whose signal has already aborted without starting a worker', async () => {
    const ac = new AbortController()
    ac.abort()
    const started: number[] = []
    await expect(PackageSession.open(join(work, 'none.apkg'), { signal: ac.signal, onWorker: { start: (id) => started.push(id) } })).rejects.toMatchObject({ code: 'cancelled' })
    expect(started).toEqual([])
  })

  it('passes on a package error from the worker', async () => {
    writeFileSync(join(work, 'not.apkg'), 'not a zip')
    await expect(PackageSession.open(join(work, 'not.apkg'), { tempDir: temp })).rejects.toMatchObject({ code: 'not_zip' })
  })
})

describe('package media reads', () => {
  it('reject as cancelled when their signal has aborted', async () => {
    const contents = await readPackage(writeLegacyPackage(work, sample()), {}, { tempDir: temp })
    const ac = new AbortController()
    ac.abort()
    await expect(contents.media[0].read({ signal: ac.signal })).rejects.toMatchObject({ code: 'cancelled' })
    expect(await contents.media[0].read()).toEqual(PNG)
  })
})

describe('CardService.importPackage against changed data', () => {
  async function prepared(history = true) {
    const contents = await readPackage(writeLegacyPackage(work, sample()), {}, { tempDir: temp })
    const plan = buildPackagePlan(contents, {}, { decks: [], questions: [] }, new Map())
    return preparePackageImport(plan, { fsrs: DEFAULT_FSRS_SETTINGS, retentions: {}, history })
  }

  it('uses a deck created since the plan and skips a question stored since as a duplicate', async () => {
    const { repo, cards } = setup()
    const p = await prepared()
    const bio = repo.createDeck('bio')
    const cellsDeck = repo.createDeck('Cells', bio.id)
    repo.createCard(cellsDeck.id, 'what is dna?', 'x')
    const res = cards.importPackage(p, { mode: 'manual', history: true, fsrs: DEFAULT_FSRS_SETTINGS })
    expect(res).toMatchObject({ imported: 2, duplicates: 1, deckIds: [cellsDeck.id] })
    expect(repo.listDecks().map((d) => d.name).sort()).toEqual(['Cells', 'bio'])
  })

  it('refuses, writing nothing, when a target deck was deleted or a retention or setting changed', async () => {
    const { repo, cards } = setup()
    const deck = repo.createDeck('Target')
    const contents = await readPackage(writeLegacyPackage(work, sample()), {}, { tempDir: temp })
    const plan = buildPackagePlan(contents, { fallbackDeckId: deck.id }, { decks: [deck], questions: [] }, new Map())
    plan.cards.forEach((c) => {
      c.deckId = deck.id
      delete c.newDeck
    })
    const p = preparePackageImport(plan, { fsrs: DEFAULT_FSRS_SETTINGS, retentions: { [deck.id]: null }, history: true })
    repo.setDeckRetention(deck.id, 0.8)
    expect(() => cards.importPackage(p, { mode: 'manual', history: true, fsrs: DEFAULT_FSRS_SETTINGS })).toThrow(PACKAGE_CHANGED)
    repo.setDeckRetention(deck.id, null)
    expect(() => cards.importPackage(p, { mode: 'manual', history: true, fsrs: { ...DEFAULT_FSRS_SETTINGS, maximumInterval: 100 } })).toThrow(PACKAGE_CHANGED)
    repo.deleteDeck(deck.id)
    expect(() => cards.importPackage(p, { mode: 'manual', history: false, fsrs: DEFAULT_FSRS_SETTINGS })).toThrow(PACKAGE_CHANGED)
    expect(count(repo, 'cards')).toBe(0)
    expect(count(repo, 'review_log')).toBe(0)
  })

  it('starts the cards new when committed with history off even if prepared with it', async () => {
    const { repo, cards } = setup()
    const res = cards.importPackage(await prepared(true), { mode: 'manual', history: false, fsrs: DEFAULT_FSRS_SETTINGS })
    expect(res.reviews).toBe(0)
    expect(count(repo, 'review_log')).toBe(0)
    expect(repo.listCards().every((c) => (repo.getFsrsState(c.id)!.state as { reps: number }).reps === 0)).toBe(true)
  })

  it('refuses a prepared history that is not well formed', async () => {
    const { repo, cards } = setup()
    const p = await prepared(true)
    const h = p.cards.find((c) => c.history)!.history!
    h.ratings[0] = 9 as never
    expect(() => cards.importPackage(p, { mode: 'manual', history: true, fsrs: DEFAULT_FSRS_SETTINGS })).toThrow(/review history could not be prepared/)
    expect(count(repo, 'cards')).toBe(0)
  })
})
