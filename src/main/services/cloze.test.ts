import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'

const T0 = new Date('2026-11-01T10:00:00Z')

/** Concurrency 0 keeps every job queued, so tests can count them. */
function setup() {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marking = new MarkingService(repo, () => new KeywordMarker({}), async () => undefined)
  const client: LlmClient = { chat: async () => JSON.stringify(sampleCheckSet()) }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => 0, onChange: () => {} })
  const changes: (string | null)[] = []
  const cards = new CardService(repo, queue, marking, scheduler, (id) => changes.push(id))
  const deck = repo.createDeck('Biology')
  const jobs = (cardId: string) =>
    (repo.db.prepare("SELECT COUNT(*) AS n FROM generation_jobs WHERE card_id = ? AND status = 'queued'").get(cardId) as { n: number }).n
  const allJobs = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM generation_jobs').get() as { n: number }).n
  const noteCount = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM notes').get() as { n: number }).n
  /** Gives a card checks, a ready status, a schedule and one review. */
  const studied = (cardId: string) => {
    const cs = repo.insertCheckSet({ card_id: cardId, parent_id: null, author: 'generator', json: sampleCheckSet() })
    repo.setActiveCheckSet(cardId, cs.id)
    repo.setCardStatus(cardId, 'ready')
    scheduler.ensureScheduled(cardId, T0)
    scheduler.apply(cardId, 3, 'manual', null, T0)
    return cs.id
  }
  return { repo, cards, deck, jobs, allJobs, noteCount, studied, changes }
}

const PASSAGE = 'The {{c1::mitochondria}} makes {{c2::ATP::energy molecule}}'
const THREE = '{{c1::Mitochondria}} make {{c2::ATP}} from {{c3::glucose}}'
const EDITED = '{{c1::Mitochondria}} make {{c2::adenosine triphosphate}} from food, using {{c4::oxygen}}'

describe('CardService.createCloze', () => {
  it('saves a cloze note and one queued card per gap number', () => {
    const { repo, cards, deck, jobs } = setup()
    const [a, b] = cards.createCloze(deck.id, ` ${PASSAGE} `, ' Seen in biology 101 ', ['bio', 'Cells', 'bio'])
    expect(a).toMatchObject({ kind: 'free', status: 'queued', deck_id: deck.id, question: 'The […] makes ATP', answer: 'mitochondria' })
    expect(b).toMatchObject({ kind: 'free', status: 'queued', deck_id: deck.id, question: 'The mitochondria makes [energy molecule]', answer: 'ATP' })
    expect(a.note).toEqual({ id: a.note!.id, kind: 'cloze', ord: 1 })
    expect(b.note).toEqual({ id: a.note!.id, kind: 'cloze', ord: 2 })
    expect([jobs(a.id), jobs(b.id)]).toEqual([1, 1])
    expect(a.tags).toEqual(['bio', 'Cells'])
    expect(b.tags).toEqual(['bio', 'Cells'])
    expect(cards.getNote(a.note!.id)!.fields).toEqual({ text: PASSAGE, extra: 'Seen in biology 101' })
    // The note's card list carries each card's tags, sorted as a card's are.
    expect(cards.getNote(a.note!.id)!.cards).toEqual([
      { id: a.id, ord: 1, tags: ['bio', 'Cells'] },
      { id: b.id, ord: 2, tags: ['bio', 'Cells'] }
    ])
    repo.replaceCardTags(b.id, ['zeta', 'Alpha'])
    expect(cards.getNote(a.note!.id)!.cards[1].tags).toEqual(['Alpha', 'zeta'])
    expect(repo.listCards(deck.id)).toHaveLength(2)
  })

  it('uses the gap number as the ord and makes one card for a repeated number', () => {
    const { cards, deck } = setup()
    const made = cards.createCloze(deck.id, '{{c2::Na}} and {{c2::K}} cross; {{c5::Ca}} waits', '')
    expect(made.map((c) => [c.note!.ord, c.question, c.answer])).toEqual([
      [2, '[…] and […] cross; Ca waits', 'Na; K'],
      [5, 'Na and K cross; […] waits', 'Ca']
    ])
  })

  it.each([
    ['no gaps', 'The mitochondria makes ATP', /no gaps/],
    ['a nested gap', 'The {{c1::mito {{c2::chondria}} x}} makes ATP', /inside another gap/],
    ['an unclosed gap', 'The {{c1::mitochondria makes ATP', /not closed/]
  ])('refuses a passage with %s and saves nothing, as does the preview', (_name, text, error) => {
    const { repo, cards, deck, allJobs, noteCount } = setup()
    expect(() => cards.createCloze(deck.id, text, '')).toThrow(error)
    expect(() => cards.previewCloze(text)).toThrow(error)
    expect(repo.listCards()).toHaveLength(0)
    expect(noteCount()).toBe(0)
    expect(allJobs()).toBe(0)
  })

  it('refuses bad tags or a missing deck and saves nothing', () => {
    const { repo, cards, deck, noteCount } = setup()
    expect(() => cards.createCloze(deck.id, PASSAGE, '', ['two words'])).toThrow(/whitespace|space/i)
    expect(() => cards.createCloze('missing', PASSAGE, '')).toThrow(/deck not found/)
    expect(repo.listCards()).toHaveLength(0)
    expect(noteCount()).toBe(0)
  })
})

describe('CardService.previewCloze', () => {
  it('lists the cards and filled passage of a new passage, all added', () => {
    const { repo, cards } = setup()
    expect(cards.previewCloze(PASSAGE)).toEqual({
      cards: [
        { ord: 1, question: 'The […] makes ATP', answer: 'mitochondria' },
        { ord: 2, question: 'The mitochondria makes [energy molecule]', answer: 'ATP' }
      ],
      passage: 'The mitochondria makes ATP',
      added: [1, 2],
      changed: [],
      unchanged: [],
      removed: []
    })
    expect(repo.listCards()).toHaveLength(0)
  })

  it('refuses a note that is not a cloze note', () => {
    const { cards, deck } = setup()
    const [a] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse')
    expect(() => cards.previewCloze(PASSAGE, a.note!.id)).toThrow(/not a cloze note/)
    expect(() => cards.previewCloze(PASSAGE, 'missing')).toThrow(/no longer exists/)
  })
})

describe('CardService.editCloze', () => {
  it('keeps unchanged cards, regenerates changed ones, deletes removed gaps and queues new ones', () => {
    const { repo, cards, deck, jobs, studied, noteCount } = setup()
    const [c1, c2, c3] = cards.createCloze(deck.id, THREE, '', ['bio'])
    const noteId = c1.note!.id
    const checks = [studied(c1.id), studied(c2.id), studied(c3.id)]
    const before1 = { card: repo.getCard(c1.id)!, fsrs: repo.getFsrsState(c1.id), log: repo.listReviewLog(c1.id), jobs: jobs(c1.id) }
    const fsrs2 = repo.getFsrsState(c2.id)
    const jobs2 = jobs(c2.id)

    const preview = cards.previewCloze(EDITED, noteId)
    expect(preview).toMatchObject({ added: [4], changed: [2], unchanged: [1], removed: [3] })
    expect(repo.getCard(c3.id)).toBeDefined()
    expect(cards.getNote(noteId)!.fields.text).toBe(THREE)

    const result = cards.editCloze(noteId, EDITED, 'Cell respiration', true)
    expect(result).toMatchObject({ added: [4], changed: [2], unchanged: [1], removed: [3] })
    expect(result.note.fields).toEqual({ text: EDITED, extra: 'Cell respiration' })
    expect(result.note.cards.map((c) => c.ord)).toEqual([1, 2, 4])

    // Card 1: its gap is unchanged, so it keeps its checks, status and schedule; its question follows the passage.
    expect(repo.getCard(c1.id)).toMatchObject({
      ...before1.card,
      question: '[…] make adenosine triphosphate from food, using oxygen',
      answer: 'Mitochondria',
      updated_at: expect.any(String)
    })
    expect(repo.getCard(c1.id)!.active_check_set_id).toBe(checks[0])
    expect(repo.getFsrsState(c1.id)).toEqual(before1.fsrs)
    expect(repo.listReviewLog(c1.id)).toEqual(before1.log)
    expect(jobs(c1.id)).toBe(before1.jobs)

    // Card 2: new text, regenerating, schedule kept.
    expect(repo.getCard(c2.id)).toMatchObject({
      status: 'queued',
      question: 'Mitochondria make […] from food, using oxygen',
      answer: 'adenosine triphosphate'
    })
    expect(jobs(c2.id)).toBe(jobs2 + 1)
    expect(repo.getFsrsState(c2.id)).toEqual(fsrs2)

    // Card 3: deleted. Card 4: new, queued, same deck and tags.
    expect(repo.getCard(c3.id)).toBeUndefined()
    const c4 = repo.getCard(result.note.cards.find((c) => c.ord === 4)!.id)!
    expect(c4).toMatchObject({ status: 'queued', deck_id: deck.id, question: 'Mitochondria make adenosine triphosphate from food, using […]', answer: 'oxygen', tags: ['bio'] })
    expect(c4.note).toEqual({ id: noteId, kind: 'cloze', ord: 4 })
    expect(jobs(c4.id)).toBe(1)
    expect(repo.getFsrsState(c4.id)).toBeUndefined()
    expect(noteCount()).toBe(1)
  })

  it('resets only the changed cards’ schedules when the schedule is not kept', () => {
    const { repo, cards, deck, studied } = setup()
    const [c1, c2] = cards.createCloze(deck.id, THREE, '')
    studied(c1.id)
    studied(c2.id)
    cards.editCloze(c1.note!.id, EDITED, '', false)
    expect(repo.listReviewLog(c1.id)).toHaveLength(1)
    expect(repo.listReviewLog(c2.id)).toHaveLength(0)
  })

  it('regenerates a card whose hint changed, even with the same hidden text', () => {
    const { cards, deck, jobs } = setup()
    const [c1, c2] = cards.createCloze(deck.id, '{{c1::a}} {{c2::b}}', '')
    expect(cards.editCloze(c1.note!.id, '{{c1::a::letter}} {{c2::b}}', '', true)).toMatchObject({ changed: [1], unchanged: [2] })
    expect([jobs(c1.id), jobs(c2.id)]).toEqual([2, 1])
  })

  it('leaves every card alone when only the extra changes', () => {
    const { cards, deck, jobs } = setup()
    const made = cards.createCloze(deck.id, THREE, '')
    const result = cards.editCloze(made[0].note!.id, THREE, 'A note', true)
    expect(result).toMatchObject({ added: [], changed: [], unchanged: [1, 2, 3], removed: [] })
    expect(made.map((c) => jobs(c.id))).toEqual([1, 1, 1])
  })

  it('keeps the note when every old gap is replaced and notifies a deletion-only edit', () => {
    const { repo, cards, deck, changes } = setup()
    const [c1] = cards.createCloze(deck.id, '{{c1::a}} b', '')
    const noteId = c1.note!.id
    const swapped = cards.editCloze(noteId, 'a {{c2::b}}', '', true)
    expect(swapped).toMatchObject({ added: [2], removed: [1] })
    expect(repo.getCard(c1.id)).toBeUndefined()
    expect(swapped.note.cards.map((c) => c.ord)).toEqual([2])

    cards.editCloze(noteId, '{{c2::a}} {{c3::b}}', '', true)
    changes.length = 0
    const dropped = cards.editCloze(noteId, 'a {{c3::b}}', '', true)
    expect(dropped).toMatchObject({ added: [], changed: [], unchanged: [3], removed: [2] })
    expect(changes).toEqual([null])
  })

  it('puts new gaps’ cards in the lowest-ord card’s deck when the cards are in different decks', () => {
    const { repo, cards, deck } = setup()
    const other = repo.createDeck('Chemistry')
    const [c1, c2] = cards.createCloze(deck.id, '{{c1::a}} {{c2::b}}', '')
    cards.move([c1.id], other.id)
    const result = cards.editCloze(c2.note!.id, '{{c1::a}} {{c2::b}} {{c3::c}}', '', true)
    expect(result.added).toEqual([3])
    expect(repo.getCard(result.note.cards.find((c) => c.ord === 3)!.id)!.deck_id).toBe(other.id)
    expect(repo.getCard(c2.id)!.deck_id).toBe(deck.id)
  })

  it('notifies the renderer when only unchanged cards’ questions are refreshed', () => {
    const { repo, cards, deck, jobs, studied, changes } = setup()
    const [c1] = cards.createCloze(deck.id, '{{c1::Paris}} is the capital of France', '')
    const csId = studied(c1.id)
    const fsrs = repo.getFsrsState(c1.id)
    changes.length = 0
    const result = cards.editCloze(c1.note!.id, '{{c1::Paris}} lies on the Seine', '', true)
    expect(result).toMatchObject({ added: [], changed: [], unchanged: [1], removed: [] })
    expect(repo.getCard(c1.id)).toMatchObject({ question: '[…] lies on the Seine', status: 'ready', active_check_set_id: csId })
    expect(repo.getFsrsState(c1.id)).toEqual(fsrs)
    expect(jobs(c1.id)).toBe(1)
    expect(changes).toEqual([null])
  })

  it('recreates a kept gap’s card rather than deleting the note’s last card', () => {
    const { repo, cards, deck, noteCount, jobs } = setup()
    const [c1, c2] = cards.createCloze(deck.id, '{{c1::a}} {{c2::b}}', '')
    const noteId = c1.note!.id
    repo.deleteCard(c2.id)
    expect(cards.previewCloze('a {{c2::b}}', noteId)).toMatchObject({ added: [2], changed: [], unchanged: [], removed: [1] })
    const result = cards.editCloze(noteId, 'a {{c2::b}}', '', true)
    expect(result).toMatchObject({ added: [2], removed: [1] })
    expect(result.note).toMatchObject({ id: noteId, fields: { text: 'a {{c2::b}}', extra: '' } })
    expect(result.note.cards.map((c) => c.ord)).toEqual([2])
    expect(repo.getCard(c1.id)).toBeUndefined()
    const c2new = repo.getCard(result.note.cards[0].id)!
    expect(c2new).toMatchObject({ status: 'queued', deck_id: deck.id, question: 'a […]', answer: 'b' })
    expect(jobs(c2new.id)).toBe(1)
    expect(noteCount()).toBe(1)
  })

  it('does not recreate a gap whose card was deleted on its own', () => {
    const { repo, cards, deck } = setup()
    const [c1, c2] = cards.createCloze(deck.id, '{{c1::a}} {{c2::b}}', '')
    repo.deleteCard(c2.id)
    expect(cards.previewCloze('{{c1::a}} {{c2::B}}', c1.note!.id)).toMatchObject({ added: [], changed: [], unchanged: [1], removed: [] })
    const result = cards.editCloze(c1.note!.id, '{{c1::a}} {{c2::B}}', '', true)
    expect(result.note.cards.map((c) => c.ord)).toEqual([1])
  })

  it('refuses an invalid passage or a non-cloze note and changes nothing', () => {
    const { repo, cards, deck, jobs } = setup()
    const made = cards.createCloze(deck.id, THREE, '')
    const noteId = made[0].note!.id
    expect(() => cards.editCloze(noteId, '{{c1::a {{c2::b}} c}}', '', true)).toThrow(/inside another gap/)
    expect(cards.getNote(noteId)!.fields.text).toBe(THREE)
    expect(made.map((c) => repo.getCard(c.id)!.question)).toEqual(made.map((c) => c.question))
    expect(made.map((c) => jobs(c.id))).toEqual([1, 1, 1])

    const [r] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse')
    expect(() => cards.editCloze(r.note!.id, THREE, '', true)).toThrow(/not a cloze note/)
  })

  it('works the same through editNote', () => {
    const { repo, cards, deck } = setup()
    const [c1, , c3] = cards.createCloze(deck.id, THREE, '')
    const note = cards.editNote(c1.note!.id, { text: EDITED, extra: '' }, true)
    expect(note.cards.map((c) => c.ord)).toEqual([1, 2, 4])
    expect(repo.getCard(c3.id)).toBeUndefined()
  })

  it('refuses a direct text edit of a cloze card', () => {
    const { repo, cards, deck } = setup()
    const [c1] = cards.createCloze(deck.id, PASSAGE, '')
    expect(() => cards.editText(c1.id, 'Q', 'A', true)).toThrow(/Edit this card’s note instead/)
    expect(repo.getCard(c1.id)!.question).toBe('The […] makes ATP')
  })
})
