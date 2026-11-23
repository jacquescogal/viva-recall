import { describe, expect, it, vi } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'

function setup(concurrency = 2) {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marker = new KeywordMarker({ kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] })
  const marking = new MarkingService(repo, () => marker, async () => undefined)
  const llm = { calls: 0, active: 0, maxActive: 0 }
  const client: LlmClient = {
    async chat() {
      llm.calls++
      llm.active++
      llm.maxActive = Math.max(llm.maxActive, llm.active)
      await new Promise((r) => setTimeout(r, 2))
      llm.active--
      return JSON.stringify(sampleCheckSet())
    }
  }
  const changes: (string | null)[] = []
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => concurrency, onChange: (id) => changes.push(id) })
  const cards = new CardService(repo, queue, marking, scheduler, (id) => changes.push(id))
  return { repo, queue, cards, llm, changes }
}

const FILE = 'deck,question,answer\nBiology,What is ATP?,Energy currency of cells\nBiology,What is DNA?,Genetic material\nChemistry,What is pH?,A measure of acidity\n'

async function drain(repo: ReturnType<typeof memoryRepo>) {
  for (let i = 0; i < 400; i++) {
    const n = repo.db.prepare("SELECT COUNT(*) AS n FROM cards WHERE status IN ('queued','generating')").get() as { n: number }
    if (n.n === 0) return
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('queue did not drain')
}

describe('CardService import', () => {
  it('preview leaves the database untouched and omits the full card list', () => {
    const { repo, cards } = setup()
    const plan = cards.previewImport(FILE, {})
    expect(plan.toImport).toBe(3)
    expect(plan.newDecks).toEqual(['Biology', 'Chemistry'])
    expect('cards' in plan).toBe(false)
    expect(repo.listDecks()).toHaveLength(0)
  })

  it('manual import: ready, manually marked and due, with no generation', () => {
    const { repo, cards, llm, changes } = setup()
    const res = cards.import(FILE, {}, 'manual')
    expect(res.imported).toBe(3)
    expect(res.deckIds).toHaveLength(2)
    const all = repo.listCards()
    expect(all.every((c) => c.status === 'ready' && c.manual_marking)).toBe(true)
    expect(all.every((c) => repo.getFsrsState(c.id))).toBe(true)
    expect(llm.calls).toBe(0)
    expect(changes).toEqual([null])
  })

  it('generate import: queued, then generated at the configured concurrency', async () => {
    const { repo, cards, llm } = setup(2)
    const file = 'question,answer\n' + Array.from({ length: 6 }, (_, i) => `Q${i},Borrowing costs more so people buy less ${i}`).join('\n')
    const deck = repo.createDeck('Econ')
    cards.import(file, { fallbackDeckId: deck.id }, 'generate')
    expect(repo.listCards().every((c) => c.status === 'queued' || c.status === 'generating')).toBe(true)
    await drain(repo)
    expect(llm.calls).toBe(6)
    expect(llm.maxActive).toBeLessThanOrEqual(2)
  })

  it('a failure partway leaves no cards or decks', () => {
    const { repo, cards } = setup()
    const real = repo.createCard.bind(repo)
    let n = 0
    vi.spyOn(repo, 'createCard').mockImplementation((...args) => {
      if (++n === 3) throw new Error('disk full')
      return real(...args)
    })
    expect(() => cards.import(FILE, {}, 'manual')).toThrow('disk full')
    expect(repo.listDecks()).toHaveLength(0)
    expect(repo.db.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
  })

  it('refuses to import when rows need a fallback deck', () => {
    const { cards } = setup()
    expect(() => cards.import('What is ATP?,Energy\n', {}, 'manual')).toThrow('Choose a deck for rows without one')
  })

  it('respects a duplicate added between preview and import', () => {
    const { repo, cards } = setup()
    expect(cards.previewImport(FILE, {}).toImport).toBe(3)
    const bio = repo.createDeck('biology')
    repo.createCard(bio.id, 'what is ATP?', 'Something')
    expect(cards.import(FILE, {}, 'manual').imported).toBe(2)
    expect(repo.listDecks().map((d) => d.name)).toEqual(['biology', 'Chemistry'])
  })

  it('turning manual off on an imported card queues it for generation', async () => {
    const { repo, cards, queue } = setup()
    queue.stop()
    cards.import(FILE, {}, 'manual')
    const card = repo.listCards()[0]
    await cards.setManual(card.id, false)
    expect(repo.getCard(card.id)?.status).toBe('queued')
  })

  it('exports the given cards as CSV in order, ignoring deleted ids', () => {
    const { repo, cards } = setup()
    cards.import(FILE, {}, 'manual')
    const [a, b] = repo.listCards().sort((x, y) => x.question.localeCompare(y.question))
    const { csv, count } = cards.exportCsv([b.id, 'gone', a.id])
    expect(count).toBe(2)
    expect(csv).toBe('\uFEFFdeck,question,answer\r\nBiology,What is DNA?,Genetic material\r\nBiology,What is ATP?,Energy currency of cells\r\n')
  })
})
