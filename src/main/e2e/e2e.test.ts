import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_LEECH, isLeech } from '@shared/leech'
import type { Cipher } from '../config'
import { AppContext } from '../context'
import { JevMarker } from '../marker/jev'
import { solarSystemTemplatePath } from '../templates/template'
import { startE2e } from './run'
import { E2E_SEEDED_KEY, loadFixture, seedE2eFixture } from './seed'
import { mediaRefs } from '@shared/richText'
import { guardMainFetch, StubLlm, StubMarker, STUB_MARKER_VERSION, type BlockedRequest } from './stubs'
import { readE2eSwitch } from './switch'

const cipher: Cipher = { isAvailable: () => true, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() }
const FIXTURE = join(__dirname, '../../../e2e/fixture.json')

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function context(stubs?: { marker: StubMarker; llm: StubLlm }) {
  const dir = mkdtempSync(join(tmpdir(), 'viva-e2e-'))
  dirs.push(dir)
  return new AppContext({
    dbFile: join(dir, 'study.db'),
    fixturesFile: join(__dirname, '../../../resources/fixtures/fixtures.json'),
    solarSystemTemplateFile: solarSystemTemplatePath(),
    cipher,
    onCardChanged: () => {},
    stubs
  })
}

describe('e2e switch', () => {
  /** A fresh temp directory standing in for os.tmpdir(), with a throwaway user-data dir inside it. */
  function temp() {
    const tempDir = mkdtempSync(join(tmpdir(), 'viva-e2e-tmp-'))
    dirs.push(tempDir)
    const userData = join(tempDir, 'user-data')
    mkdirSync(userData)
    return { tempDir, userData }
  }
  const envFor = (userData: string) => ({ VIVA_RECALL_E2E: '1', VIVA_RECALL_E2E_USER_DATA: userData, VIVA_RECALL_E2E_FIXTURE: '/tmp/f.json' })

  it('is off without the flag, whatever else is set', () => {
    const { tempDir, userData } = temp()
    expect(readE2eSwitch({}, false, tempDir)).toBeNull()
    expect(readE2eSwitch({ ...envFor(userData), VIVA_RECALL_E2E: undefined }, false, tempDir)).toBeNull()
    expect(readE2eSwitch({ ...envFor(userData), VIVA_RECALL_E2E: 'true' }, false, tempDir)).toBeNull()
  })

  it('is off in a packaged app even with the flag', () => {
    const { tempDir, userData } = temp()
    expect(readE2eSwitch(envFor(userData), true, tempDir)).toBeNull()
  })

  it('is on with the flag and a user-data dir inside the temp directory', () => {
    const { tempDir, userData } = temp()
    expect(readE2eSwitch(envFor(userData), false, tempDir)).toEqual({ userDataDir: userData, fixtureFile: '/tmp/f.json' })
  })

  it('follows symlinks on both sides (e.g. /tmp -> /private/tmp)', () => {
    const { tempDir, userData } = temp()
    const linkedTemp = join(tempDir, '..', `${basename(tempDir)}-link`)
    symlinkSync(tempDir, linkedTemp)
    dirs.push(linkedTemp)
    expect(readE2eSwitch(envFor(userData), false, linkedTemp)?.userDataDir).toBe(userData)
    expect(readE2eSwitch(envFor(join(linkedTemp, 'user-data')), false, tempDir)).not.toBeNull()
  })

  it('refuses a user-data dir outside the temp directory, such as a real profile', () => {
    const { tempDir } = temp()
    const outside = temp().userData
    expect(() => readE2eSwitch(envFor(outside), false, tempDir)).toThrow(/must be an existing directory inside the temp directory/)
    // The temp directory itself, a path escaping it, and a missing directory are refused too.
    expect(() => readE2eSwitch(envFor(tempDir), false, tempDir)).toThrow(/inside the temp directory/)
    expect(() => readE2eSwitch(envFor(join(tempDir, '..', 'elsewhere')), false, tempDir)).toThrow(/inside the temp directory/)
    expect(() => readE2eSwitch(envFor(join(tempDir, 'missing')), false, tempDir)).toThrow(/inside the temp directory/)
    // Without a tempDir argument the OS temp directory is used: the developer's home is outside it.
    expect(() => readE2eSwitch(envFor(homedir()), false)).toThrow(/inside the temp directory/)
  })

  it('refuses to run without absolute paths rather than touch the real user data', () => {
    const { tempDir, userData } = temp()
    expect(() => readE2eSwitch({ VIVA_RECALL_E2E: '1' }, false, tempDir)).toThrow(/USER_DATA/)
    expect(() => readE2eSwitch({ ...envFor(userData), VIVA_RECALL_E2E_FIXTURE: 'f.json' }, false, tempDir)).toThrow(/FIXTURE/)
  })
})

describe('startE2e', () => {
  it('moves user data, guards fetch, and records external links instead of opening them', async () => {
    const paths: [string, string][] = []
    const host = { fetch: globalThis.fetch } as Parameters<typeof startE2e>[2] & object
    const run = startE2e({ setPath: (name: string, p: string) => void paths.push([name, p]) } as never, { userDataDir: '/tmp/x', fixtureFile: '/tmp/f' }, host)
    expect(paths).toEqual([['userData', '/tmp/x']])
    await expect(host.fetch('https://api.typesafe.ai/')).rejects.toThrow(/refused/)
    run.blockExternal('https://docs.typesafe.ai')
    expect(host.__vivaRecallE2e!.blocked).toEqual([
      { via: 'main', url: 'https://api.typesafe.ai/' },
      { via: 'external', url: 'https://docs.typesafe.ai' }
    ])
    run.blockOpenPath('/tmp/x/backups')
    expect(host.__vivaRecallE2e!.opened).toEqual(['/tmp/x/backups'])
    run.relaunch()
    await expect(run.pickDatabaseFile()).resolves.toBeNull()
    expect(host.__vivaRecallE2e!.relaunches()).toBe(1)
    expect(host.__vivaRecallE2e!.filePicks()).toBe(1)
    await expect(run.pickImageFile()).resolves.toBe('/tmp/fixture-shapes.png')
    expect(host.__vivaRecallE2e!.imagePicks()).toBe(1)
    // The real global fetch was left alone.
    expect(globalThis.fetch).not.toBe(host.fetch)
  })
})

describe('AppContext without stubs (a normal run)', () => {
  it('builds the configured real marker', () => {
    expect(context().marker()).toBeInstanceOf(JevMarker)
  })
})

describe('e2e stubs', () => {
  it('replace the marker and agents in AppContext', () => {
    const stubs = { marker: new StubMarker(), llm: new StubLlm() }
    const ctx = context(stubs)
    expect(ctx.marker()).toBe(stubs.marker)
    expect(ctx.llm('generator')).toBe(stubs.llm)
    expect(ctx.llm('appeal')).toBe(stubs.llm)
  })

  it('mark by words shared with a check, ignoring words from the question', async () => {
    const m = new StubMarker()
    const checks = {
      kp1: { instructions: 'Does `learner_answer` name the nucleus as the organelle holding the DNA?', criteria: { true: 'y', false: 'n' } },
      mc1: { instructions: 'Does `learner_answer` name the ribosome as where the DNA is kept?', criteria: { true: 'y', false: 'n' } }
    }
    const question = "Which organelle holds most of a cell's DNA?"
    expect(await m.noul({ question, learner_answer: 'The nucleus.' }, checks)).toMatchObject({ kp1: 0.95, mc1: 0.05 })
    expect(await m.noul({ question, learner_answer: 'The organelle... the ribosome?' }, checks)).toMatchObject({ kp1: 0.05, mc1: 0.95 })
    expect(await m.modelVersion()).toBe(STUB_MARKER_VERSION)
  })

  it('hold marker requests (counted on arrival) until released', async () => {
    const m = new StubMarker()
    m.hold()
    let done = false
    const p = m.noul({ question: 'q', learner_answer: 'a' }, {}).then(() => (done = true))
    await new Promise((r) => setTimeout(r, 10))
    expect([m.calls, done]).toEqual([1, false])
    m.release()
    await p
    expect(done).toBe(true)
  })

  it('never answer from an agent', async () => {
    await expect(new StubLlm().chat([], { system: 'x' })).rejects.toThrow(/e2e stub/)
  })

  it('refuse and record every main-process fetch', async () => {
    const log: BlockedRequest[] = []
    const target = { fetch: globalThis.fetch }
    guardMainFetch(target, log)
    await expect(target.fetch('https://api.typesafe.ai/v1/systemone')).rejects.toThrow(/refused/)
    expect(log).toEqual([{ via: 'main', url: 'https://api.typesafe.ai/v1/systemone' }])
  })
})

describe('e2e fixture seeding', () => {
  // Seeding is relative to now, and the due queue reads the real clock.
  const now = new Date()

  it('seeds decks, cards, history and dates relative to now, once', () => {
    const ctx = context({ marker: new StubMarker(), llm: new StubLlm() })
    expect(seedE2eFixture(ctx, loadFixture(FIXTURE), now)).toBe(true)
    ctx.start()
    const decks = ctx.repo.listDecks({ includeArchived: true })
    const byName = (n: string) => decks.find((d) => d.name === n)!
    expect(byName('Cells').parent_id).toBe(byName('Biology').id)
    expect(byName('Old exams').state).toBe('archived')
    expect(byName('Spanish').state).toBe('inactive')
    expect(ctx.config.get().setupComplete).toBe(true)
    // The e2e exam's deck: always 1 multiple-choice and 2 free-text cards an exam can use.
    const examCards = ctx.repo.listCards(byName('Exam practice').id)
    expect(byName('Exam practice').parent_id).toBeNull()
    expect(examCards.filter((c) => c.kind === 'mcq')).toHaveLength(1)
    const examFree = examCards.filter((c) => c.kind === 'free')
    expect(examFree).toHaveLength(2)
    expect(examFree.every((c) => c.status === 'ready' && !c.manual_marking && c.active_check_set_id)).toBe(true)

    const cards = ctx.repo.listCards(undefined, { includeArchived: true })
    expect(cards.some((c) => c.kind === 'mcq')).toBe(true)
    expect(cards.every((c) => c.status === 'ready')).toBe(true)
    // Three cards are due now in active decks (the archived one is overdue but never studied).
    const due = ctx.study.due([], undefined, 0)
    expect(due.map((d) => d.card.question)).toEqual([
      'What does the mitochondrion produce for the cell?',
      "Which organelle holds most of a cell's DNA?",
      'Which molecule carries amino acids to the ribosome?'
    ])
    // Template cards spread over the next three months, all with past reviews.
    const dueDates = cards.map((c) => ctx.repo.getFsrsState(c.id)!.due_at).sort()
    expect(dueDates.at(-1)! > new Date(now.getTime() + 80 * 86_400_000).toISOString()).toBe(true)
    expect(cards.every((c) => ctx.repo.listReviewLog(c.id).every((r) => r.reviewed_at < now.toISOString()))).toBe(true)
    expect(ctx.repo.getSetting(E2E_SEEDED_KEY)).toBeTruthy()
    // Exactly one leech at the default threshold (8 lapses), not due today and not suspended (auto-suspend is off).
    const leeches = cards.filter((c) => isLeech(c, DEFAULT_LEECH.threshold))
    expect(leeches.map((c) => [c.question, c.lapses, c.suspended])).toEqual([['What is the difference between a genotype and a phenotype?', 8, null]])

    // A few tagged cards for the Library tag filter, one tag spanning two decks.
    expect(ctx.repo.listTagCounts()).toEqual([
      { tag: 'cells', count: 2 },
      { tag: 'dna', count: 2 },
      { tag: 'energy', count: 2 }
    ])

    // One card with a stored image (kept by the start-up sweep) and one whose image is missing.
    const diagrams = ctx.repo.listCards(byName('Diagrams').id)
    const refsOf = (start: string) => mediaRefs(diagrams.find((c) => c.question.startsWith(start))!.question)
    const stored = refsOf('Which shape')
    const missing = refsOf('What does this diagram')
    expect(stored).toHaveLength(1)
    expect(ctx.media.has(stored[0])).toBe(true)
    expect(missing).toEqual(['f'.repeat(64)])
    expect(ctx.media.has(missing[0])).toBe(false)

    expect(seedE2eFixture(ctx, loadFixture(FIXTURE), now)).toBe(false)
    expect(ctx.repo.listCards(undefined, { includeArchived: true })).toHaveLength(cards.length)
  })

  it('marks the fixture answers the e2e flow gives without any network', async () => {
    const marker = new StubMarker()
    const ctx = context({ marker, llm: new StubLlm() })
    seedE2eFixture(ctx, loadFixture(FIXTURE), new Date())
    const [a, b] = ctx.study.due([], undefined, 0)
    expect(await ctx.study.submit(a.card.id, "It makes ATP, the cell's energy currency.")).toMatchObject({ decision: { verdict: 'correct' } })
    expect(await ctx.study.submit(b.card.id, "I think it's the ribosome.")).toMatchObject({ decision: { verdict: 'wrong', subtype: 'misconception' } })
    expect(await ctx.study.submit(b.card.id, 'The nucleus.')).toMatchObject({ decision: { verdict: 'correct' } })
    expect(marker.calls).toBe(3)
  })
})
