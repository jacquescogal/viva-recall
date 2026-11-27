import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import { memoryRepo } from '../testing/helpers'

function setup() {
  const repo = memoryRepo()
  const bio = repo.createDeck('Bio')
  const chem = repo.createDeck('Chem')
  const card = repo.createMcqCard(bio.id, 'Q?', { options: ['A', 'B'], correct: 0 })
  return { repo, bio, chem, card }
}

describe('card_tags storage (migration 18)', () => {
  it('holds a tag once per card, compared case-insensitively', () => {
    const { repo, card } = setup()
    const ins = repo.db.prepare('INSERT INTO card_tags (card_id, tag) VALUES (?, ?)')
    ins.run(card.id, 'Formula')
    expect(() => ins.run(card.id, 'formula')).toThrow(/UNIQUE/)
  })

  it('refuses a tag for a card that does not exist', () => {
    const { repo } = setup()
    expect(() => repo.db.prepare('INSERT INTO card_tags (card_id, tag) VALUES (?, ?)').run('nope', 'x')).toThrow(/FOREIGN KEY/)
  })
})

describe('Card.tags', () => {
  it('is empty for an untagged card', () => {
    const { repo, card } = setup()
    expect(repo.getCard(card.id)!.tags).toEqual([])
    expect(repo.listCards()[0].tags).toEqual([])
  })

  it('is sorted on every card read', () => {
    const { repo, bio, card } = setup()
    repo.replaceCardTags(card.id, ['formula', 'Ch-4'])
    const want = ['Ch-4', 'formula']
    expect(repo.getCard(card.id)!.tags).toEqual(want)
    expect(repo.listCards(bio.id)[0].tags).toEqual(want)
    expect(repo.listCards()[0].tags).toEqual(want)
    expect(repo.listCards(undefined, { includeArchived: true })[0].tags).toEqual(want)
    expect(repo.listCardsSince('2000-01-01')[0].tags).toEqual(want)
    expect(repo.examCandidates([bio.id])[0].tags).toEqual(want)
    new Scheduler(repo).ensureScheduled(card.id)
    expect(repo.dueCards([bio.id], new Date(Date.now() + 60_000).toISOString())[0].card.tags).toEqual(want)
  })

  it('keeps each card’s own tags in a list', () => {
    const { repo, bio, card } = setup()
    const other = repo.createMcqCard(bio.id, 'Q2?', { options: ['A', 'B'], correct: 0 })
    repo.replaceCardTags(card.id, ['a'])
    repo.replaceCardTags(other.id, ['b', 'c'])
    const byId = new Map(repo.listCards(bio.id).map((c) => [c.id, c.tags]))
    expect(byId.get(card.id)).toEqual(['a'])
    expect(byId.get(other.id)).toEqual(['b', 'c'])
  })
})

describe('tags on duplicate and delete', () => {
  it('a duplicate copies the tags with their spelling', () => {
    const { repo, chem, card } = setup()
    repo.replaceCardTags(card.id, ['Formula', 'ch-4'])
    const copy = repo.duplicateCard(card.id, chem.id)
    expect(copy.tags).toEqual(['ch-4', 'Formula'])
    expect(repo.listTagCounts()).toEqual([
      { tag: 'ch-4', count: 2 },
      { tag: 'Formula', count: 2 }
    ])
  })

  it('deleting a card removes its tags', () => {
    const { repo, bio, card } = setup()
    const other = repo.createMcqCard(bio.id, 'Q2?', { options: ['A', 'B'], correct: 0 })
    repo.replaceCardTags(card.id, ['formula', 'only'])
    repo.replaceCardTags(other.id, ['formula'])
    repo.deleteCard(card.id)
    expect(repo.db.prepare('SELECT count(*) FROM card_tags WHERE card_id = ?').pluck().get(card.id)).toBe(0)
    expect(repo.listTagCounts()).toEqual([{ tag: 'formula', count: 1 }])
  })

  it('deleting a deck with its cards removes their tags', () => {
    const { repo, bio, card } = setup()
    repo.replaceCardTags(card.id, ['formula'])
    repo.deleteDeck(bio.id, { mode: 'delete_cards' })
    expect(repo.listTagCounts()).toEqual([])
  })
})
