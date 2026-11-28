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
// them with the card.

function setup() {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marking = new MarkingService(repo, () => new KeywordMarker({}), async () => undefined)
  const client: LlmClient = { chat: async () => JSON.stringify(sampleCheckSet()) }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => 0, onChange: () => {} })
  const cards = new CardService(repo, queue, marking, scheduler)
  const deck = repo.createDeck('Biology')
  const cardCount = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n
  return { repo, cards, deck, cardCount }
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
