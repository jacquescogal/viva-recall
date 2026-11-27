import { describe, expect, it } from 'vitest'
import type { AppContext } from '../context'
import { buildHandlers } from '../ipc'
import { CARD_SEARCH_LIMIT, CardService } from '../services/cards'
import { memoryRepo } from '../testing/helpers'
import { likeEscape, type Repo } from './repo'

const search = (repo: Repo, q: string, opts: { includeArchived?: boolean; limit?: number } = {}) =>
  repo.searchCards(q, { limit: 50, ...opts })
const questions = (repo: Repo, q: string, opts: { includeArchived?: boolean } = {}) =>
  search(repo, q, opts)
    .hits.map((h) => h.question)
    .sort()

describe('Repo.searchCards', () => {
  it('matches question, answer and multiple-choice option text, ignoring case', () => {
    const repo = memoryRepo()
    const bio = repo.createDeck('Biology')
    const q = repo.createCard(bio.id, 'What is the boiling point of water?', '100 C')
    const a = repo.createCard(bio.id, 'Powerhouse of the cell?', 'Mitochondria')
    const m = repo.createMcqCard(bio.id, 'Which is a dwarf planet?', { options: ['Ceres', 'Pluto', 'Mars'], correct: 0 })
    repo.createCard(bio.id, 'Unrelated', 'nothing')

    expect(search(repo, 'BOILING').hits).toEqual([
      { id: q.id, deck_id: bio.id, kind: 'free', question: q.question, answer: '100 C', in_question: true, in_answer: false, option: null, lapses: 0 }
    ])
    expect(search(repo, 'mitochond').hits).toMatchObject([{ id: a.id, in_question: false, in_answer: true, option: null }])
    expect(search(repo, 'pluto').hits).toMatchObject([{ id: m.id, kind: 'mcq', in_question: false, in_answer: false, option: 'Pluto' }])
    // The correct option is the answer, so it counts as an answer match rather than an option.
    expect(search(repo, 'ceres').hits).toMatchObject([{ id: m.id, in_answer: true, option: null }])
  })

  it('does not match JSON syntax in stored options', () => {
    const repo = memoryRepo()
    const d = repo.createDeck('D')
    repo.createMcqCard(d.id, 'Q', { options: ['A', 'B'], correct: 0 })
    expect(search(repo, 'correct').hits).toEqual([])
    expect(search(repo, '"').hits).toEqual([])
  })

  it('matches %, _ and \\ literally', () => {
    const repo = memoryRepo()
    const d = repo.createDeck('D')
    for (const text of ['100% sure?', '1000 sure?', 'a_b', 'axb', 'back\\slash', 'backslash']) repo.createCard(d.id, text, 'x')
    expect(questions(repo, '0%')).toEqual(['100% sure?'])
    expect(questions(repo, '%')).toEqual(['100% sure?'])
    expect(questions(repo, 'a_b')).toEqual(['a_b'])
    expect(questions(repo, '_')).toEqual(['a_b'])
    expect(questions(repo, 'k\\s')).toEqual(['back\\slash'])
    expect(likeEscape('5%_\\')).toBe('5\\%\\_\\\\')
  })

  it('leaves out effectively archived decks unless includeArchived, and keeps inactive ones', () => {
    const repo = memoryRepo()
    const space = repo.createDeck('Space')
    const old = repo.createDeck('Old', space.id)
    const paused = repo.createDeck('Paused')
    repo.createCard(space.id, 'Comet in active', 'x')
    repo.createCard(old.id, 'Comet in archived child', 'x')
    repo.createCard(paused.id, 'Comet in inactive', 'x')
    repo.setDeckState(old.id, 'archived')
    repo.setDeckState(paused.id, 'inactive')
    expect(questions(repo, 'comet')).toEqual(['Comet in active', 'Comet in inactive'])
    expect(questions(repo, 'comet', { includeArchived: true })).toEqual(['Comet in active', 'Comet in archived child', 'Comet in inactive'])
    // Archiving the parent hides the child's cards too.
    repo.setDeckState(old.id, 'active')
    repo.setDeckState(space.id, 'archived')
    expect(questions(repo, 'comet')).toEqual(['Comet in inactive'])
  })

  it('caps the hits and counts the rest, question matches first', () => {
    const repo = memoryRepo()
    const d = repo.createDeck('D')
    const answerOnly = repo.createCard(d.id, 'Something', 'atom')
    for (let i = 0; i < 6; i++) repo.createCard(d.id, `Atom ${i}`, 'x')
    const res = search(repo, 'atom', { limit: 4 })
    expect(res.hits).toHaveLength(4)
    expect(res.more).toBe(3)
    expect(res.hits.every((h) => h.in_question)).toBe(true)
    expect(search(repo, 'atom', { limit: 10 })).toMatchObject({ more: 0 })
    expect(search(repo, 'atom', { limit: 10 }).hits.at(-1)!.id).toBe(answerOnly.id)
    expect(search(repo, 'zzz', { limit: 4 })).toEqual({ hits: [], more: 0 })
  })

  it('matches nothing for an empty query', () => {
    const repo = memoryRepo()
    repo.createCard(repo.createDeck('D').id, 'Q', 'A')
    expect(search(repo, '')).toEqual({ hits: [], more: 0 })
  })
})

describe('card search service and channel', () => {
  const setup = () => {
    const repo = memoryRepo()
    const cards = new CardService(repo, {} as never, {} as never, {} as never)
    const handlers = buildHandlers({ repo, cards } as unknown as AppContext, () => undefined)
    return { repo, cards, handlers }
  }

  it('trims the query, ignores a blank one and limits to CARD_SEARCH_LIMIT', () => {
    const { repo, cards } = setup()
    const d = repo.createDeck('D')
    for (let i = 0; i < CARD_SEARCH_LIMIT + 10; i++) repo.createCard(d.id, `Atom ${i}`, 'x')
    const res = cards.search('  atom  ')
    expect(res.hits).toHaveLength(CARD_SEARCH_LIMIT)
    expect(res.more).toBe(10)
    expect(cards.search('   ')).toEqual({ hits: [], more: 0 })
  })

  it('cards:search passes includeArchived through', () => {
    const { repo, handlers } = setup()
    const d = repo.createDeck('D')
    repo.createCard(d.id, 'Comet', 'x')
    repo.setDeckState(d.id, 'archived')
    expect(handlers['cards:search']('comet').hits).toEqual([])
    expect(handlers['cards:search']('comet', { includeArchived: true }).hits).toHaveLength(1)
  })
})
