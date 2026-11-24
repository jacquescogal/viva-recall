import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Cipher } from '../config'
import { AppContext } from '../context'
import type { Repo } from '../db/repo'
import type { Marker, MarkerChecks, MarkerState } from '../marker/marker'
import { SEEDED_TEMPLATES_KEY, type SeededTemplates } from './seed'
import { flattenCards, loadTemplate, solarSystemTemplatePath } from './template'

const cipher: Cipher = {
  isAvailable: () => true,
  encrypt: (s) => Buffer.from(s),
  decrypt: (b) => b.toString()
}

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** An AppContext over a real database file, as the app builds it, with generator calls counted. */
function app(opts: { dir?: string; template?: string } = {}) {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'viva-seed-'))
  if (!opts.dir) dirs.push(dir)
  const ctx = new AppContext({
    dbFile: join(dir, 'study.db'),
    fixturesFile: join(__dirname, '../../../resources/fixtures/fixtures.json'),
    solarSystemTemplateFile: opts.template ?? solarSystemTemplatePath(),
    cipher,
    onCardChanged: () => {}
  })
  const llmCalls: string[] = []
  ctx.llm = (agent) => {
    llmCalls.push(agent)
    throw new Error(`unexpected ${agent} request`)
  }
  return { ctx, dir, llmCalls, close: () => ctx.repo.db.close() }
}

const template = loadTemplate(solarSystemTemplatePath())
const templateCards = flattenCards(template)

function count(repo: Repo, table: string): number {
  return (repo.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
}

function deckByPath(repo: Repo, path: string[]) {
  let parent: string | null = null
  let deck
  for (const name of path) {
    deck = repo.listDecks().find((d) => d.name === name && d.parent_id === parent)
    if (!deck) return undefined
    parent = deck.id
  }
  return deck
}

/**
 * Stands in for Jev: a key point answers yes when the learner answer is the card's expected answer;
 * misconceptions and off-target checks answer no.
 */
class ExpectedAnswerMarker implements Marker {
  readonly kind = 'jev' as const
  calls = 0
  constructor(private expected: string) {}
  async modelVersion() {
    return 'jev-1.14.0'
  }
  async noul(state: MarkerState, checks: MarkerChecks) {
    this.calls++
    const match = state.learner_answer.trim() === this.expected
    const out: Record<string, number> = {}
    for (const id of Object.keys(checks)) {
      if (id === 'is_attempt') out[id] = 0.95
      else if (id.startsWith('kp')) out[id] = match ? 0.95 : 0.05
      else out[id] = 0.05
    }
    return out
  }
}

describe('TemplateSeeder at startup', () => {
  it('fresh install: seeds the tree with ready cards, v1 checks and seeded banks, and no generation', () => {
    const { ctx, llmCalls, close } = app()
    ctx.start()
    const { repo } = ctx

    const root = deckByPath(repo, ['Solar System'])!
    expect(root.parent_id).toBeNull()
    for (const child of ['Planets', 'Moons', 'Sun & Small Bodies']) expect(deckByPath(repo, ['Solar System', child])).toBeDefined()

    expect(repo.listCards()).toHaveLength(templateCards.length)
    for (const tc of templateCards) {
      const deck = deckByPath(repo, tc.deckPath)!
      const card = repo.listCards(deck.id).find((c) => c.question === tc.question)!
      expect(card).toBeDefined()
      expect(card.answer).toBe(tc.answer)
      expect(card.status).toBe('ready')
      expect(card.kind).toBe('free')
      expect(card.manual_marking).toBe(false)
      const cs = repo.activeCheckSet(card.id)!
      expect(cs.version).toBe(1)
      expect(cs.author).toBe('generator')
      expect(cs.prompt_version).toBe('template:solar-system@1')
      expect(cs.markability_passed).toBe(true)
      expect(cs.json).toEqual(tc.check_set)
      const bank = repo.listBank(card.id)
      expect(bank.every((b) => b.source === 'seeded')).toBe(true)
      expect(bank.map((b) => [b.answer, b.expected_verdict])).toEqual(tc.check_set.test_answers.map((t) => [t.answer, t.expected]))
      expect(repo.getFsrsState(card.id)).toBeDefined()
    }

    expect(count(repo, 'generation_jobs')).toBe(0)
    expect(llmCalls).toEqual([])
    const rec = repo.getSetting<SeededTemplates>(SEEDED_TEMPLATES_KEY)!['solar-system']
    expect(rec).toMatchObject({ version: 1, created: true })
    close()
  })

  it('does not recreate the deck after the user deletes it', () => {
    const first = app()
    first.ctx.start()
    const repo = first.ctx.repo
    const root = deckByPath(repo, ['Solar System'])!
    for (const d of repo.listDecks().filter((d) => d.parent_id === root.id)) repo.deleteDeck(d.id, { mode: 'delete_cards' })
    repo.deleteDeck(root.id, { mode: 'delete_cards' })
    expect(repo.listDecks()).toEqual([])
    first.close()

    const second = app({ dir: first.dir })
    second.ctx.start()
    expect(second.ctx.repo.listDecks()).toEqual([])
    expect(second.ctx.repo.listCards()).toEqual([])
    second.close()
  })

  it('existing top-level "Solar System" deck: adds nothing and records the seeding', () => {
    const first = app()
    // Simulate an install from before this version: a user deck with the same name, no seeding record.
    const mine = first.ctx.repo.createDeck('solar system ')
    const card = first.ctx.repo.createCard(mine.id, 'My question', 'My answer')
    first.close()

    const second = app({ dir: first.dir })
    second.ctx.start()
    const { repo } = second.ctx
    expect(repo.listDecks().map((d) => d.id)).toEqual([mine.id])
    expect(repo.listCards().map((c) => c.id)).toEqual([card.id])
    expect(repo.getSetting<SeededTemplates>(SEEDED_TEMPLATES_KEY)!['solar-system']).toMatchObject({ created: false })
    second.close()
  })

  it('a "Solar System" subdeck does not block seeding', () => {
    const first = app()
    first.ctx.repo.createDeck('Solar System', first.ctx.repo.createDeck('Astronomy').id)
    first.close()
    const second = app({ dir: first.dir })
    second.ctx.start()
    expect(second.ctx.repo.topLevelDeckNamed('Solar System')).toBeDefined()
    expect(second.ctx.repo.listCards()).toHaveLength(templateCards.length)
    second.close()
  })

  it('unreadable template: startup continues, nothing created or recorded, next start retries', () => {
    const { ctx, dir, close } = app({ template: '/nonexistent/solar-system.json' })
    expect(() => ctx.start()).not.toThrow()
    expect(ctx.repo.listDecks()).toEqual([])
    expect(ctx.repo.getSetting(SEEDED_TEMPLATES_KEY)).toBeUndefined()
    close()

    const bad = join(dir, 'bad.json')
    writeFileSync(bad, JSON.stringify({ format_version: 2, id: 'solar-system', name: 'x', deck: { name: 'x' } }))
    const again = app({ dir, template: bad })
    again.ctx.start()
    expect(again.ctx.repo.listDecks()).toEqual([])
    again.close()

    const fixed = app({ dir })
    fixed.ctx.start()
    expect(fixed.ctx.repo.listCards()).toHaveLength(templateCards.length)
    fixed.close()
  })

  it('a seeded card is auto-marked through the normal study path with Jev and no extra setup', async () => {
    const { ctx, llmCalls, close } = app()
    ctx.start()
    const tc = templateCards.find((c) => c.id === 'closest-planet')!
    const card = ctx.repo.listCards().find((c) => c.question === tc.question)!
    const fake = new ExpectedAnswerMarker(tc.answer)
    ctx.marker = () => fake

    const r = await ctx.study.submit(card.id, tc.answer, 5_000)
    if (r.kind !== 'marked') throw new Error(`expected a mark, got ${r.kind}`)
    expect(r.decision.verdict).toBe('correct')
    expect(r.mark.check_set_id).toBe(card.active_check_set_id)
    expect(r.log?.source).toBe('auto')
    expect(fake.calls).toBeGreaterThan(0)
    expect(llmCalls).toEqual([])
    expect(count(ctx.repo, 'generation_jobs')).toBe(0)
    close()
  })
})
