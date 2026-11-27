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
  const cards = new CardService(repo, queue, marking, scheduler, () => {})
  const deck = repo.createDeck('Biology')
  const jobs = (cardId: string) =>
    (repo.db.prepare("SELECT COUNT(*) AS n FROM generation_jobs WHERE card_id = ? AND status = 'queued'").get(cardId) as { n: number }).n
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
  return { repo, scheduler, cards, deck, jobs, noteCount, studied }
}

describe('CardService.createReverse', () => {
  it('saves a note and two queued cards with swapped text', () => {
    const { repo, cards, deck, jobs } = setup()
    const [a, b] = cards.createReverse(deck.id, ' Mitochondria ', 'Powerhouse of the cell')
    expect(a).toMatchObject({ kind: 'free', status: 'queued', question: 'Mitochondria', answer: 'Powerhouse of the cell', deck_id: deck.id })
    expect(b).toMatchObject({ kind: 'free', status: 'queued', question: 'Powerhouse of the cell', answer: 'Mitochondria', deck_id: deck.id })
    expect(a.note).toEqual({ id: a.note!.id, kind: 'reverse', ord: 0 })
    expect(b.note).toEqual({ id: a.note!.id, kind: 'reverse', ord: 1 })
    expect(jobs(a.id)).toBe(1)
    expect(jobs(b.id)).toBe(1)
    expect(cards.getNote(a.note!.id)!.fields).toEqual({ front: 'Mitochondria', back: 'Powerhouse of the cell' })
    expect(repo.listCards(deck.id)).toHaveLength(2)
  })

  it('refuses a blank side or a missing deck and saves nothing', () => {
    const { repo, cards, deck, noteCount } = setup()
    expect(() => cards.createReverse(deck.id, 'Mitochondria', '  ')).toThrow(/back can’t be blank/)
    expect(() => cards.createReverse('missing', 'Mitochondria', 'Powerhouse')).toThrow(/deck not found/)
    expect(repo.listCards()).toHaveLength(0)
    expect(noteCount()).toBe(0)
  })
})

describe('CardService.addReverse', () => {
  it('keeps the card’s schedule, checks and history and queues a new sibling', () => {
    const { repo, cards, deck, jobs, studied } = setup()
    const card = cards.create(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    const csId = studied(card.id)
    const before = { card: repo.getCard(card.id)!, fsrs: repo.getFsrsState(card.id), log: repo.listReviewLog(card.id), jobs: jobs(card.id) }

    const [a, b] = cards.addReverse(card.id)
    expect(a.id).toBe(card.id)
    expect(a.note).toMatchObject({ kind: 'reverse', ord: 0 })
    expect(a).toMatchObject({ status: 'ready', active_check_set_id: csId, question: 'Mitochondria', answer: 'Powerhouse of the cell' })
    expect(repo.getFsrsState(card.id)).toEqual(before.fsrs)
    expect(repo.listReviewLog(card.id)).toEqual(before.log)
    expect(jobs(card.id)).toBe(before.jobs)

    expect(b).toMatchObject({ status: 'queued', question: 'Powerhouse of the cell', answer: 'Mitochondria', deck_id: deck.id, manual_marking: false })
    expect(b.note).toEqual({ id: a.note!.id, kind: 'reverse', ord: 1 })
    expect(jobs(b.id)).toBe(1)
    expect(repo.getFsrsState(b.id)).toBeUndefined()
    expect(cards.getNote(a.note!.id)!.fields).toEqual({ front: 'Mitochondria', back: 'Powerhouse of the cell' })
  })

  it('gives the new reverse card the card’s tags', () => {
    const { repo, cards, deck } = setup()
    const card = cards.create(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    repo.insertCardTags(card.id, ['bio', 'Ch-4'])
    const [a, b] = cards.addReverse(card.id)
    expect(b.tags).toEqual(a.tags)
    expect(b.tags).toEqual(['bio', 'Ch-4'])
  })

  it('refuses multiple-choice cards and cards already in a note', () => {
    const { repo, cards, deck, noteCount } = setup()
    const mcq = cards.createMcq(deck.id, 'Which organelle makes ATP?', [
      { text: 'Mitochondria', correct: true },
      { text: 'Ribosome', correct: false }
    ])
    expect(() => cards.addReverse(mcq.id)).toThrow(/Multiple-choice/)
    expect(repo.getCard(mcq.id)!.note).toBeNull()
    const [a, b] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse')
    expect(() => cards.addReverse(a.id)).toThrow(/already belongs to a note/)
    expect(() => cards.addReverse(b.id)).toThrow(/already belongs to a note/)
    expect(() => cards.addReverse('missing')).toThrow(/card not found/)
    expect(noteCount()).toBe(1)
    expect(repo.listCards()).toHaveLength(3)
  })
})

describe('CardService.editNote', () => {
  it('re-derives both cards, regenerates their checks and keeps their schedules', () => {
    const { repo, cards, deck, jobs, studied } = setup()
    const [a, b] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    studied(a.id)
    studied(b.id)
    const fsrs = [repo.getFsrsState(a.id), repo.getFsrsState(b.id)]
    const jobsBefore = [jobs(a.id), jobs(b.id)]

    const note = cards.editNote(a.note!.id, { front: 'Mitochondria', back: ' Makes most of the cell’s ATP ' }, true)
    expect(note.fields).toEqual({ front: 'Mitochondria', back: 'Makes most of the cell’s ATP' })
    expect(repo.getCard(a.id)).toMatchObject({ question: 'Mitochondria', answer: 'Makes most of the cell’s ATP', status: 'queued' })
    expect(repo.getCard(b.id)).toMatchObject({ question: 'Makes most of the cell’s ATP', answer: 'Mitochondria', status: 'queued' })
    expect([jobs(a.id), jobs(b.id)]).toEqual([jobsBefore[0] + 1, jobsBefore[1] + 1])
    expect([repo.getFsrsState(a.id), repo.getFsrsState(b.id)]).toEqual(fsrs)
  })

  it('resets both schedules when the schedule is not kept', () => {
    const { repo, cards, deck, studied } = setup()
    const [a, b] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    studied(a.id)
    studied(b.id)
    cards.editNote(a.note!.id, { front: 'Mitochondria', back: 'Makes ATP' }, false)
    expect(repo.listReviewLog(a.id)).toHaveLength(0)
    expect(repo.listReviewLog(b.id)).toHaveLength(0)
  })

  it('refuses blank or unknown fields and changes nothing', () => {
    const { repo, cards, deck } = setup()
    const [a] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    expect(() => cards.editNote(a.note!.id, { front: 'Mitochondria', back: '' }, true)).toThrow(/back can’t be blank/)
    expect(() => cards.editNote(a.note!.id, { front: 'M', back: 'P', extra: 'x' }, true)).toThrow(/Unknown field: extra/)
    expect(() => cards.editNote('missing', { front: 'M', back: 'P' }, true)).toThrow(/no longer exists/)
    expect(cards.getNote(a.note!.id)!.fields).toEqual({ front: 'Mitochondria', back: 'Powerhouse of the cell' })
    expect(repo.getCard(a.id)!.answer).toBe('Powerhouse of the cell')
  })

  it('updates only the cards a note still has', () => {
    const { repo, cards, deck } = setup()
    const [a, b] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    repo.deleteCard(a.id)
    const note = cards.editNote(b.note!.id, { front: 'Mitochondria', back: 'Makes ATP' }, true)
    expect(note.cards).toEqual([{ id: b.id, ord: 1, tags: [] }])
    expect(repo.getCard(b.id)).toMatchObject({ question: 'Makes ATP', answer: 'Mitochondria' })
  })

  it('turns an edit of a reverse card’s text into an edit of its note', () => {
    const { repo, cards, deck, jobs } = setup()
    const [a, b] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    cards.editText(b.id, 'Powerhouse of the cell', 'The mitochondrion', true)
    expect(cards.getNote(a.note!.id)!.fields).toEqual({ front: 'The mitochondrion', back: 'Powerhouse of the cell' })
    expect(repo.getCard(a.id)).toMatchObject({ question: 'The mitochondrion', answer: 'Powerhouse of the cell' })
    expect(repo.getCard(b.id)).toMatchObject({ question: 'Powerhouse of the cell', answer: 'The mitochondrion' })
    expect([jobs(a.id), jobs(b.id)]).toEqual([2, 2])
  })

  it('refuses a text edit of a card in another kind of note', () => {
    const { repo, cards, deck } = setup()
    const note = repo.createNote('cloze', { text: 'The {{c1::mitochondrion}} makes ATP' })
    const card = repo.createCard(deck.id, 'The [...] makes ATP', 'mitochondrion', { note: { id: note.id, ord: 1 } })
    expect(() => cards.editText(card.id, 'Q', 'A', true)).toThrow(/Edit this card’s note instead/)
    expect(repo.getCard(card.id)!.question).toBe('The [...] makes ATP')
  })
})

describe('note cards elsewhere', () => {
  it('keeps the sibling working when one card is deleted, and drops the note with the last', () => {
    const { repo, cards, deck, noteCount, studied, scheduler } = setup()
    const [a, b] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    studied(b.id)
    repo.deleteCard(a.id)
    expect(noteCount()).toBe(1)
    expect(repo.getCard(b.id)!.note).toMatchObject({ ord: 1 })
    expect(repo.dueCards([deck.id], new Date('2027-06-01').toISOString()).map((d) => d.card.id)).toEqual([b.id])
    scheduler.apply(b.id, 3, 'manual', null, new Date('2027-06-01'))
    repo.deleteCard(b.id)
    expect(noteCount()).toBe(0)
  })

  it('duplicates a note card as a standalone card', () => {
    const { cards, deck } = setup()
    const [a] = cards.createReverse(deck.id, 'Mitochondria', 'Powerhouse of the cell')
    const copy = cards.duplicate(a.id, deck.id)
    expect(copy.note).toBeNull()
    expect(cards.getNote(a.note!.id)!.cards).toHaveLength(2)
  })
})
