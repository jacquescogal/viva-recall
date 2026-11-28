import { describe, expect, it } from 'vitest'
import type { AppContext } from '../context'
import { buildHandlers } from '../ipc'
import { CHANNELS } from '@shared/ipc'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'

// Write cards gives every card it makes the Tags field's tags: create and createMcq take them optionally and save
// them with the card. Its "Mark these myself" option asks create for a self-marked card ({ manual: true }).

function setup() {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marking = new MarkingService(repo, () => new KeywordMarker({}), async () => undefined)
  const client: LlmClient = { chat: async () => JSON.stringify(sampleCheckSet()) }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => 0, onChange: () => {} })
  const cards = new CardService(repo, queue, marking, scheduler)
  const deck = repo.createDeck('Biology')
  const cardCount = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n
  const jobCount = (cardId: string) => (repo.db.prepare('SELECT COUNT(*) AS n FROM generation_jobs WHERE card_id = ?').get(cardId) as { n: number }).n
  return { repo, cards, deck, cardCount, jobCount }
}

const OPTIONS = [
  { text: '1945', correct: true },
  { text: '1918', correct: false }
]
const LONG = 'x'.repeat(41)

describe('creating cards with tags', () => {
  it('create saves the tags, cleaned, with the card', () => {
    const { repo, cards, deck } = setup()
    const c = cards.create(deck.id, 'Q?', 'A.', ['bio', 'ch-4', 'BIO'])
    expect(c.tags).toEqual(['bio', 'ch-4'])
    expect(repo.getCard(c.id)!.tags).toEqual(['bio', 'ch-4'])
  })

  it('createMcq saves the tags with the card', () => {
    const { cards, deck } = setup()
    expect(cards.createMcq(deck.id, 'When did it end?', OPTIONS, ['history']).tags).toEqual(['history'])
  })

  it('without tags the cards are untagged, as before', () => {
    const { cards, deck } = setup()
    expect(cards.create(deck.id, 'Q?', 'A.').tags).toEqual([])
    expect(cards.createMcq(deck.id, 'When?', OPTIONS).tags).toEqual([])
  })

  it('a bad tag saves nothing', () => {
    const { cards, deck, cardCount } = setup()
    expect(() => cards.create(deck.id, 'Q?', 'A.', [LONG])).toThrow(/at most 40 characters/)
    expect(() => cards.create(deck.id, 'Q?', 'A.', ['has space'])).toThrow(/spaces/)
    expect(() => cards.createMcq(deck.id, 'When?', OPTIONS, [LONG])).toThrow(/at most 40 characters/)
    expect(cardCount()).toBe(0)
  })

  it('the IPC channels accept an optional tag list and pass it on', () => {
    const { repo, cards, deck } = setup()
    const handlers = buildHandlers({ repo, cards } as unknown as AppContext, () => undefined)
    for (const [ch, args] of [
      ['cards:create', [deck.id, 'Q?', 'A.', ['bio']]],
      ['cards:createMcq', [deck.id, 'When?', OPTIONS, ['bio']]],
      ['cards:create', [deck.id, 'Q?', 'A.']],
      ['cards:createMcq', [deck.id, 'When?', OPTIONS]]
    ] as const) {
      expect([ch, CHANNELS[ch].safeParse(args).success]).toEqual([ch, true])
    }
    expect(handlers['cards:create'](deck.id, 'Q?', 'A.', ['bio']).tags).toEqual(['bio'])
    expect(handlers['cards:createMcq'](deck.id, 'When?', OPTIONS, ['bio']).tags).toEqual(['bio'])
  })
})

describe('creating a self-marked card', () => {
  it('{ manual: true } saves it ready, manually marked, due now and with its tags, and queues no generation', () => {
    const { repo, cards, deck, jobCount } = setup()
    const before = Date.now()
    const c = cards.create(deck.id, 'Q?', 'A.', ['bio'], { manual: true })
    expect(c).toMatchObject({ status: 'ready', manual_marking: true, tags: ['bio'], active_check_set_id: null })
    expect(jobCount(c.id)).toBe(0)
    const fsrs = repo.getFsrsState(c.id)
    expect(fsrs).toBeTruthy()
    expect(Date.parse(fsrs!.due_at)).toBeLessThanOrEqual(Date.now())
    expect(Date.parse(fsrs!.due_at)).toBeGreaterThanOrEqual(before - 1000)
  })

  it('saves the same state as a manual-mode import', () => {
    const { repo, cards, deck } = setup()
    const made = cards.create(deck.id, 'Written?', 'A.', [], { manual: true })
    cards.import('question,answer,deck\nImported?,B.,Biology\n', { hasHeader: true }, 'manual')
    const imported = repo.listCards(deck.id).find((c) => c.question === 'Imported?')!
    const pick = (c: { status: string; manual_marking: boolean; kind: string; active_check_set_id: string | null }) => ({
      status: c.status,
      manual: c.manual_marking,
      kind: c.kind,
      checks: c.active_check_set_id
    })
    expect(pick(made)).toEqual(pick(imported))
    expect(pick(made).checks).toBeNull()
    // Both are scheduled due now: within the few milliseconds between the two saves.
    const due = (id: string) => Date.parse(repo.getFsrsState(id)!.due_at)
    expect(Math.abs(due(made.id) - due(imported.id))).toBeLessThan(1000)
    expect(due(imported.id)).toBeLessThanOrEqual(Date.now())
  })

  it('a bad tag saves nothing, self-marked or not', () => {
    const { cards, deck, cardCount } = setup()
    expect(() => cards.create(deck.id, 'Q?', 'A.', [LONG], { manual: true })).toThrow(/at most 40 characters/)
    expect(cardCount()).toBe(0)
  })

  it('without options, or with options not setting manual, the card is queued for generation as before', () => {
    const { repo, cards, deck, jobCount } = setup()
    for (const c of [cards.create(deck.id, 'Q1?', 'A.'), cards.create(deck.id, 'Q2?', 'A.', ['bio']), cards.create(deck.id, 'Q3?', 'A.', [], {})]) {
      expect(c).toMatchObject({ status: 'queued', manual_marking: false })
      expect(jobCount(c.id)).toBe(1)
      expect(repo.getFsrsState(c.id)).toBeFalsy()
    }
  })

  it('the IPC channel takes an optional options object after the tags; 3 and 4 arguments behave as before', () => {
    const { repo, cards, deck, jobCount } = setup()
    const handlers = buildHandlers({ repo, cards } as unknown as AppContext, () => undefined)
    const schema = CHANNELS['cards:create']
    expect(schema.safeParse([deck.id, 'Q?', 'A.']).success).toBe(true)
    expect(schema.safeParse([deck.id, 'Q?', 'A.', ['bio']]).success).toBe(true)
    expect(schema.safeParse([deck.id, 'Q?', 'A.', ['bio'], { manual: true }]).success).toBe(true)
    expect(schema.safeParse([deck.id, 'Q?', 'A.', ['bio'], {}]).success).toBe(true)
    expect(schema.safeParse([deck.id, 'Q?', 'A.', ['bio'], { manual: 'yes' }]).success).toBe(false)
    expect(schema.safeParse([deck.id, 'Q?', 'A.', ['bio'], { manual: true }, 'extra']).success).toBe(false)

    const old3 = handlers['cards:create'](deck.id, 'Old 3?', 'A.')
    const old4 = handlers['cards:create'](deck.id, 'Old 4?', 'A.', ['bio'])
    for (const c of [old3, old4]) {
      expect(c).toMatchObject({ status: 'queued', manual_marking: false })
      expect(jobCount(c.id)).toBe(1)
    }
    const self = handlers['cards:create'](deck.id, 'Mine?', 'A.', ['bio'], { manual: true })
    expect(self).toMatchObject({ status: 'ready', manual_marking: true, tags: ['bio'] })
    expect(jobCount(self.id)).toBe(0)
  })
})
