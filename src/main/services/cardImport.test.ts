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
    expect(csv).toBe('\uFEFFdeck,question,answer,options\r\nBiology,What is DNA?,Genetic material,\r\nBiology,What is ATP?,Energy currency of cells,\r\n')
  })

  const jobs = (repo: ReturnType<typeof memoryRepo>, cardId: string) =>
    (repo.db.prepare('SELECT COUNT(*) AS n FROM generation_jobs WHERE card_id = ?').get(cardId) as { n: number }).n
  const options = (texts: string[], correct: string) => texts.map((text) => ({ text, correct: text === correct }))

  it('exports a multiple-choice card with its options and correct answer', () => {
    const { repo, cards } = setup()
    const deck = repo.createDeck('Space')
    const mcq = cards.createMcq(deck.id, 'Which planet is largest?', options(['Mars', 'Venus', 'Jupiter'], 'Jupiter'))
    const { csv } = cards.exportCsv([mcq.id])
    expect(csv).toBe('\uFEFFdeck,question,answer,options\r\nSpace,Which planet is largest?,Jupiter,"Mars\nVenus\nJupiter"\r\n')
  })

  it.each(['manual', 'generate'] as const)('re-imports an exported multiple-choice card into an empty database (%s)', async (mode) => {
    const source = setup()
    const deck = source.repo.createDeck('Space')
    const mcq = source.cards.createMcq(deck.id, 'Which planet is largest?', options(['Mars', 'Venus', 'Jupiter'], 'Jupiter'))
    const { csv } = source.cards.exportCsv([mcq.id])

    const { repo, cards, llm } = setup()
    expect(cards.previewImport(csv, {}).toImport).toBe(1)
    const res = cards.import(csv, {}, mode)
    expect(res.imported).toBe(1)
    const [card] = repo.listCards()
    expect(card).toMatchObject({ kind: 'mcq', status: 'ready', question: 'Which planet is largest?', answer: 'Jupiter', mcq: { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 } })
    expect(repo.getFsrsState(card.id)).toBeTruthy()
    expect(jobs(repo, card.id)).toBe(0)
    await new Promise((r) => setTimeout(r, 10))
    expect(llm.calls).toBe(0)
  })

  it('generate import queues only the free-text rows', async () => {
    const { repo, cards, changes } = setup()
    const file = 'deck,question,answer,options\nSpace,Largest planet?,Jupiter,"Mars\nJupiter"\nSpace,Why is Mars red?,Iron oxide in the soil,\n'
    cards.import(file, {}, 'generate')
    const byQ = new Map(repo.listCards().map((c) => [c.question, c]))
    const mcq = byQ.get('Largest planet?')!
    const free = byQ.get('Why is Mars red?')!
    expect(mcq.status).toBe('ready')
    expect(jobs(repo, mcq.id)).toBe(0)
    expect(['queued', 'generating']).toContain(free.status)
    expect(jobs(repo, free.id)).toBe(1)
    expect(changes).toContain(null)
    await drain(repo)
  })

  it('a generate import of only multiple-choice rows still notifies the renderer', () => {
    const { cards, changes } = setup()
    cards.import('deck,question,answer,options\nSpace,Largest planet?,Jupiter,"Mars\nJupiter"\n', {}, 'generate')
    expect(changes).toEqual([null])
  })

  it('does not import a row whose answer matches none of its options', () => {
    const { repo, cards } = setup()
    const file = 'deck,question,answer,options\nSpace,Largest planet?,Saturn,"Mars\nVenus\nJupiter"\n'
    const plan = cards.previewImport(file, {})
    expect(plan.skipped.invalid).toBe(1)
    expect(plan.invalidLines).toEqual([2])
    expect(cards.import(file, {}, 'manual').imported).toBe(0)
    expect(repo.listCards()).toHaveLength(0)
  })
  describe('Anki deck paths', () => {
    const FILE_PATHS = 'deck,question,answer\nBiology::Cells,What is ATP?,Energy currency\nbiology :: cells,What is DNA?,Genetic material\n'
    const tree = (repo: ReturnType<typeof memoryRepo>) =>
      repo
        .listDecks({ includeArchived: true })
        .map((d) => repo.deckPath(d.id))
        .sort()

    it('with no decks, previews both levels as new decks and creates them nested', () => {
      const { repo, cards } = setup()
      expect(cards.previewImport(FILE_PATHS, {}).newDecks).toEqual(['Biology', 'Biology / Cells'])
      const res = cards.import(FILE_PATHS, {}, 'manual')
      expect(res.imported).toBe(2)
      const bio = repo.topLevelDeckNamed('Biology')!
      const cells = repo.listDecks().find((d) => d.parent_id === bio.id)!
      expect(cells.name).toBe('Cells')
      expect(tree(repo)).toEqual(['Biology', 'Biology / Cells'])
      expect(repo.listCards().every((c) => c.deck_id === cells.id)).toBe(true)
      expect(res.deckIds).toEqual([cells.id])
    })

    it('creates only the missing level under an existing parent', () => {
      const { repo, cards } = setup()
      const bio = repo.createDeck('Biology')
      expect(cards.previewImport(FILE_PATHS, {}).newDecks).toEqual(['Biology / Cells'])
      cards.import(FILE_PATHS, {}, 'manual')
      expect(tree(repo)).toEqual(['Biology', 'Biology / Cells'])
      expect(repo.listDecks().find((d) => d.name === 'Cells')?.parent_id).toBe(bio.id)
    })

    it('reuses an archived parent', () => {
      const { repo, cards } = setup()
      const bio = repo.createDeck('Biology')
      repo.setDeckState(bio.id, 'archived')
      cards.import(FILE_PATHS, {}, 'manual')
      expect(tree(repo)).toEqual(['Biology', 'Biology / Cells'])
      expect(repo.listDecks({ includeArchived: true }).find((d) => d.name === 'Cells')?.parent_id).toBe(bio.id)
    })

    it('creates multiple-choice rows in nested decks too', () => {
      const { repo, cards } = setup()
      cards.import('deck,question,answer,options\nSpace::Planets,Largest planet?,Jupiter,"Mars\nJupiter"\n', {}, 'generate')
      const [card] = repo.listCards()
      expect(card.kind).toBe('mcq')
      expect(repo.deckPath(card.deck_id)).toBe('Space / Planets')
    })

    it('exports a nested card with its :: path and imports it back nested', () => {
      const source = setup()
      const bio = source.repo.createDeck('Biology')
      const cells = source.repo.createDeck('Cells', bio.id)
      const card = source.repo.createCard(cells.id, 'What is ATP?', 'Energy currency')
      const { csv } = source.cards.exportCsv([card.id])
      expect(csv).toBe('\uFEFFdeck,question,answer,options\r\nBiology::Cells,What is ATP?,Energy currency,\r\n')

      const { repo, cards } = setup()
      cards.import(csv, {}, 'manual')
      expect(tree(repo)).toEqual(['Biology', 'Biology / Cells'])
      expect(repo.deckPath(repo.listCards()[0].deck_id)).toBe('Biology / Cells')
    })
  })

  describe('tags', () => {
    const TAGGED = 'Deck,Question,Answer,Tags\nBiology,What is ATP?,Energy currency of cells,bio  Ch-4 ch-4\nBiology,What is DNA?,Genetic material,\nSpace,Largest planet?,Jupiter,space\n'
    const tagsOf = (repo: ReturnType<typeof memoryRepo>) => Object.fromEntries(repo.listCards().map((c) => [c.question, c.tags]))
    const tagRows = (repo: ReturnType<typeof memoryRepo>) => (repo.db.prepare('SELECT COUNT(*) AS n FROM card_tags').get() as { n: number }).n

    it.each(['manual', 'generate'] as const)('gives each card its row tags (%s)', (mode) => {
      const { repo, cards, queue } = setup()
      queue.stop()
      expect(cards.previewImport(TAGGED, {}).tags).toEqual({ distinct: 3, dropped: 0 })
      expect(cards.import(TAGGED, {}, mode).imported).toBe(3)
      expect(tagsOf(repo)).toEqual({ 'What is ATP?': ['bio', 'Ch-4'], 'What is DNA?': [], 'Largest planet?': ['space'] })
      expect(repo.listTagCounts().map((t) => t.tag)).toEqual(['bio', 'Ch-4', 'space'])
    })

    it('a failure partway leaves no tags either', () => {
      const { repo, cards } = setup()
      const real = repo.createCard.bind(repo)
      let n = 0
      vi.spyOn(repo, 'createCard').mockImplementation((...args) => {
        if (++n === 3) throw new Error('disk full')
        return real(...args)
      })
      expect(() => cards.import(TAGGED, {}, 'manual')).toThrow('disk full')
      expect(repo.db.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
      expect(tagRows(repo)).toBe(0)
    })

    it('imports a row whose tag is too long, without that tag', () => {
      const { repo, cards } = setup()
      const text = `question,answer,tags\nWhat is ATP?,Energy currency,bio ${'x'.repeat(41)}\n`
      expect(cards.previewImport(text, { fallbackDeckId: repo.createDeck('Bio').id }).tags).toEqual({ distinct: 1, dropped: 1 })
      cards.import(text, { fallbackDeckId: repo.listDecks()[0].id }, 'manual')
      expect(repo.listCards()[0].tags).toEqual(['bio'])
    })

    it('exports a tags column only when a card has tags, space-separated', () => {
      const { repo, cards } = setup()
      cards.import(TAGGED, {}, 'manual')
      const byQ = Object.fromEntries(repo.listCards().map((c) => [c.question, c.id]))
      expect(cards.exportCsv([byQ['What is ATP?'], byQ['What is DNA?']]).csv).toBe(
        '\uFEFFdeck,question,answer,options,tags\r\nBiology,What is ATP?,Energy currency of cells,,bio Ch-4\r\nBiology,What is DNA?,Genetic material,,\r\n'
      )
      expect(cards.exportCsv([byQ['What is DNA?']]).csv).toBe('\uFEFFdeck,question,answer,options\r\nBiology,What is DNA?,Genetic material,\r\n')
    })

    it('round-trips tags through an export into an empty database', () => {
      const source = setup()
      const deck = source.repo.createDeck('Space')
      const mcq = source.cards.createMcq(deck.id, 'Which planet is largest?', options(['Mars', 'Venus', 'Jupiter'], 'Jupiter'))
      const free = source.repo.createCard(deck.id, 'Why is Mars red?', 'Iron oxide on its surface')
      const plain = source.repo.createCard(deck.id, 'What orbits Earth?', 'The Moon')
      source.repo.replaceCardTags(mcq.id, ['planets', 'Ch-4'])
      source.repo.replaceCardTags(free.id, ['bio::cells', 'mars'])
      const { csv } = source.cards.exportCsv([mcq.id, free.id, plain.id])

      const { repo, cards } = setup()
      expect(cards.import(csv, {}, 'manual').imported).toBe(3)
      expect(tagsOf(repo)).toEqual(tagsOf(source.repo))
      expect(tagsOf(repo)['Which planet is largest?']).toEqual(['Ch-4', 'planets'])
    })
  })

  describe('cloze rows', () => {
    // 2 cloze rows (3 gap numbers) and 1 basic row, as a plain-text note export with header lines.
    const CLOZE = [
      '#separator:tab',
      '#html:true',
      '#notetype column:1',
      '#deck column:2',
      '#tags column:5',
      'Cloze\tBio\tThe {{c1::nucleus}} holds {{c2::DNA}}\tSee chapter 2\tbio',
      'Cloze\tBio\t{{c1::Mitochondria}} make ATP\t\tbio cells',
      'Basic\tBio\tWhat is ATP?\tEnergy currency of cells\tbio'
    ].join('\n')

    it('previews 2 cloze notes making 3 cards plus 1 card, none skipped', () => {
      const { cards } = setup()
      expect(cards.previewImport(CLOZE, {})).toMatchObject({ toImport: 4, clozeNotes: 2, clozeCards: 3, skipped: { invalid: 0, duplicate: 0 } })
    })

    it('generate mode: 4 cards, the cloze cards share their notes and every card is queued', () => {
      const { repo, cards, queue } = setup()
      queue.stop()
      expect(cards.import(CLOZE, {}, 'generate').imported).toBe(4)
      const all = repo.listCards()
      expect(all).toHaveLength(4)
      expect(all.every((c) => c.status === 'queued' && !c.manual_marking && jobs(repo, c.id) === 1)).toBe(true)
      const byNote = new Map<string, number[]>()
      for (const c of all) if (c.note) byNote.set(c.note.id, [...(byNote.get(c.note.id) ?? []), c.note.ord].sort())
      expect([...byNote.values()].sort()).toEqual([[1], [1, 2]])
      expect(all.filter((c) => !c.note).map((c) => c.question)).toEqual(['What is ATP?'])
    })

    it('manual mode: every card is ready, manually marked and scheduled, with nothing queued', () => {
      const { repo, cards, llm } = setup()
      cards.import(CLOZE, {}, 'manual')
      const all = repo.listCards()
      expect(all).toHaveLength(4)
      expect(all.every((c) => c.status === 'ready' && c.manual_marking && repo.getFsrsState(c.id) && jobs(repo, c.id) === 0)).toBe(true)
      expect(all.filter((c) => c.note)).toHaveLength(3)
      expect(llm.calls).toBe(0)
    })

    it("keeps the answer field as the note's extra and gives each card the row's tags", () => {
      const { repo, cards } = setup()
      cards.import(CLOZE, {}, 'manual')
      const gapped = repo.listCards().filter((c) => c.note && c.note.ord === 2)
      expect(gapped).toHaveLength(1)
      const note = repo.getNote(gapped[0].note!.id)!
      expect(note.fields).toEqual({ text: 'The {{c1::nucleus}} holds {{c2::DNA}}', extra: 'See chapter 2' })
      expect(note.cards.map((c) => repo.getCard(c.id)!.tags)).toEqual([['bio'], ['bio']])
      const q = Object.fromEntries(repo.listCards().map((c) => [c.question, c]))
      expect(q['The […] holds DNA'].answer).toBe('nucleus')
      expect(q['[…] make ATP'].tags).toEqual(['bio', 'cells'])
    })

    it('writes tags in one batch per distinct tag list, not per card', () => {
      const { repo, cards } = setup()
      const batch = vi.spyOn(repo, 'insertTagsOn')
      const single = vi.spyOn(repo, 'insertCardTags')
      cards.import(CLOZE, {}, 'manual')
      expect(single).not.toHaveBeenCalled()
      expect(batch.mock.calls.map(([ids, tags]) => [ids.length, tags])).toEqual([
        [3, ['bio']],
        [1, ['bio', 'cells']]
      ])
    })

    it('a passage already in the target deck is a duplicate; re-importing the file adds nothing', () => {
      const { repo, cards } = setup()
      cards.import(CLOZE, {}, 'manual')
      expect(cards.previewImport(CLOZE, {})).toMatchObject({ toImport: 0, clozeNotes: 0, skipped: { duplicate: 3 } })
      expect(cards.import(CLOZE, {}, 'manual').imported).toBe(0)
      expect(repo.listCards()).toHaveLength(4)
    })

    it('counts an unclosed gap as invalid with its line', () => {
      const { cards } = setup()
      const plan = cards.previewImport('deck,question,answer\nBio,Q1,A1\nBio,The {{c1::nucleus holds DNA,\n', {})
      expect(plan.skipped.invalid).toBe(1)
      expect(plan.invalidLines).toEqual([3])
    })

    it('a failure while saving a cloze card leaves no notes, cards or tags', () => {
      const { repo, cards } = setup()
      const real = repo.createCard.bind(repo)
      let n = 0
      vi.spyOn(repo, 'createCard').mockImplementation((...args) => {
        if (++n === 2) throw new Error('disk full')
        return real(...args)
      })
      expect(() => cards.import(CLOZE, {}, 'generate')).toThrow('disk full')
      expect(repo.db.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
      expect(repo.db.prepare('SELECT COUNT(*) AS n FROM notes').get()).toEqual({ n: 0 })
      expect(repo.db.prepare('SELECT COUNT(*) AS n FROM generation_jobs').get()).toEqual({ n: 0 })
    })
  })
})
