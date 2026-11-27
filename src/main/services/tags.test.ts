import { describe, expect, it } from 'vitest'
import { TAGS_PER_CARD_MAX } from '@shared/tags'
import type { AppContext } from '../context'
import { buildHandlers, toIpcError } from '../ipc'
import { CHANNELS } from '@shared/ipc'
import { memoryRepo } from '../testing/helpers'
import { TagService } from './tags'

function setup() {
  const repo = memoryRepo()
  const changes: (string | null)[] = []
  const tags = new TagService(repo, (id) => changes.push(id))
  const bio = repo.createDeck('Bio')
  const chem = repo.createDeck('Chem')
  const add = (deckId = bio.id) => repo.createMcqCard(deckId, 'Q?', { options: ['A', 'B'], correct: 0 })
  const tagsOf = (cardId: string) => repo.getCard(cardId)!.tags
  return { repo, tags, changes, bio, chem, add, tagsOf }
}

const many = (n: number, prefix = 't') => Array.from({ length: n }, (_, i) => `${prefix}${i}`)

describe('TagService.setTags', () => {
  it('drops a duplicate in another case, keeping the first spelling, and lists each with count 1', () => {
    const s = setup()
    const c = s.add()
    s.tags.setTags([c.id], ['Ch-4', 'formula', 'ch-4'])
    expect(s.tagsOf(c.id)).toEqual(['Ch-4', 'formula'])
    expect(s.tags.listTags()).toEqual([
      { tag: 'Ch-4', count: 1 },
      { tag: 'formula', count: 1 }
    ])
    expect(s.changes).toEqual([null])
  })

  it('replaces existing tags and clears them with an empty list', () => {
    const s = setup()
    const c = s.add()
    s.tags.setTags([c.id], ['old'])
    s.tags.setTags([c.id], ['new'])
    expect(s.tagsOf(c.id)).toEqual(['new'])
    s.tags.setTags([c.id], [])
    expect(s.tagsOf(c.id)).toEqual([])
    expect(s.tags.listTags()).toEqual([])
  })

  it('sets the same tags on several cards and touches updated_at', () => {
    const s = setup()
    const a = s.add()
    const b = s.add()
    s.repo.db.prepare("UPDATE cards SET updated_at = '2000-01-01T00:00:00.000Z'").run()
    s.tags.setTags([a.id, b.id, a.id], ['x'])
    expect([s.tagsOf(a.id), s.tagsOf(b.id)]).toEqual([['x'], ['x']])
    expect(s.repo.getCard(a.id)!.updated_at > '2000-01-01T00:00:00.000Z').toBe(true)
  })

  it('a missing card refuses the whole request', () => {
    const s = setup()
    const a = s.add()
    s.tags.setTags([a.id], ['keep'])
    expect(() => s.tags.setTags([a.id, 'gone'], ['x'])).toThrow('Some of these cards no longer exist')
    expect(s.tagsOf(a.id)).toEqual(['keep'])
    expect(s.changes).toEqual([null])
  })
})

describe('TagService.addTags', () => {
  it('adds to several cards, keeping a card’s existing spelling', () => {
    const s = setup()
    const a = s.add()
    const b = s.add()
    s.tags.setTags([a.id], ['Formula'])
    s.tags.addTags([a.id, b.id], ['formula', 'ch-4'])
    expect(s.tagsOf(a.id)).toEqual(['ch-4', 'Formula'])
    expect(s.tagsOf(b.id)).toEqual(['ch-4', 'formula'])
  })

  it('throws when one id no longer exists and neither card’s tags change', () => {
    const s = setup()
    const a = s.add()
    const b = s.add()
    s.tags.setTags([a.id], ['a'])
    s.repo.deleteCard(b.id)
    const before = s.changes.length
    expect(() => s.tags.addTags([a.id, b.id], ['new'])).toThrow('Some of these cards no longer exist')
    expect(s.tagsOf(a.id)).toEqual(['a'])
    expect(s.tags.listTags()).toEqual([{ tag: 'a', count: 1 }])
    expect(s.changes.length).toBe(before)
  })

  it(`refuses tags that would give a card more than ${TAGS_PER_CARD_MAX}, changing no card`, () => {
    const s = setup()
    const full = s.add()
    const other = s.add()
    s.tags.setTags([full.id], many(19))
    expect(() => s.tags.addTags([other.id, full.id], ['x', 'y'])).toThrow(`A card can have at most ${TAGS_PER_CARD_MAX} tags`)
    expect(s.tagsOf(full.id)).toHaveLength(19)
    expect(s.tagsOf(other.id)).toEqual([])
    // A tag it already has (in any case) doesn't count again.
    s.tags.addTags([full.id], ['x', 'T0'])
    expect(s.tagsOf(full.id)).toHaveLength(20)
  })
})

describe('TagService.removeTags', () => {
  it('removes tags case-insensitively and ignores tags a card lacks', () => {
    const s = setup()
    const a = s.add()
    const b = s.add()
    s.tags.setTags([a.id], ['Ch-4', 'formula'])
    s.tags.setTags([b.id], ['ch-4'])
    s.tags.removeTags([a.id, b.id], ['CH-4', 'absent'])
    expect(s.tagsOf(a.id)).toEqual(['formula'])
    expect(s.tagsOf(b.id)).toEqual([])
    expect(s.changes.at(-1)).toBeNull()
  })

  it('a missing card refuses the whole request', () => {
    const s = setup()
    const a = s.add()
    s.tags.setTags([a.id], ['x'])
    expect(() => s.tags.removeTags([a.id, 'gone'], ['x'])).toThrow('Some of these cards no longer exist')
    expect(s.tagsOf(a.id)).toEqual(['x'])
  })
})

describe('tag rules through the service', () => {
  it.each([
    ['a tag over 40 characters', ['x'.repeat(41)], 'Tags can be at most 40 characters'],
    ['a tag with whitespace', ['chapter 4'], 'Tags can’t contain spaces'],
    ['more than 20 tags', many(21), 'A card can have at most 20 tags']
  ])('refuses %s with a readable error and changes nothing', (_name, tags, message) => {
    const s = setup()
    const c = s.add()
    s.tags.setTags([c.id], ['keep'])
    expect(() => s.tags.setTags([c.id], tags)).toThrow(message)
    expect(() => s.tags.addTags([c.id], tags)).toThrow(message)
    expect(s.tagsOf(c.id)).toEqual(['keep'])
  })
})

describe('TagService.listTags', () => {
  it('lists a tag on cards in two decks once, matched case-insensitively', () => {
    const s = setup()
    const a = s.add(s.bio.id)
    const b = s.add(s.chem.id)
    const c = s.add(s.chem.id)
    s.tags.setTags([a.id], ['formula'])
    s.tags.setTags([b.id], ['formula', 'Zeta'])
    s.tags.setTags([c.id], ['Formula', 'alpha'])
    expect(s.tags.listTags()).toEqual([
      { tag: 'alpha', count: 1 },
      { tag: 'formula', count: 3 },
      { tag: 'Zeta', count: 1 }
    ])
  })

  it('on a tie, shows the spelling first in sort order', () => {
    const s = setup()
    s.tags.setTags([s.add().id], ['formula'])
    s.tags.setTags([s.add().id], ['Formula'])
    expect(s.tags.listTags()).toEqual([{ tag: 'Formula', count: 2 }])
  })
})

describe('tag IPC channels', () => {
  const handlers = () => {
    const s = setup()
    return { ...s, h: buildHandlers({ repo: s.repo, tags: s.tags } as unknown as AppContext, () => undefined) }
  }

  it('validate card ids and tag lists loosely, leaving the rules to main', () => {
    for (const ch of ['cards:setTags', 'cards:addTags', 'cards:removeTags'] as const) {
      expect(CHANNELS[ch].safeParse([['c1'], ['a', 'b']]).success).toBe(true)
      expect(CHANNELS[ch].safeParse([['c1'], []]).success).toBe(true)
      // A 41-character tag passes zod so the service can refuse it readably.
      expect(CHANNELS[ch].safeParse([['c1'], ['x'.repeat(41)]]).success).toBe(true)
      expect(CHANNELS[ch].safeParse([[], ['a']]).success).toBe(false)
      expect(CHANNELS[ch].safeParse([['c1'], 'a']).success).toBe(false)
      expect(CHANNELS[ch].safeParse([['c1'], [1]]).success).toBe(false)
    }
    expect(CHANNELS['tags:list'].safeParse([]).success).toBe(true)
  })

  it('a tag over 40 characters sent through IPC is refused with a readable message', () => {
    const { h, add } = handlers()
    const c = add()
    let err: unknown
    try {
      h['cards:setTags']([c.id], ['x'.repeat(41)])
    } catch (e) {
      err = e
    }
    expect(toIpcError(err).message).toBe(`Tags can be at most 40 characters: “${'x'.repeat(41)}”`)
  })

  it('set, add, remove and list through the handlers', () => {
    const { h, add, tagsOf } = handlers()
    const c = add()
    h['cards:setTags']([c.id], ['Ch-4', 'formula', 'ch-4'])
    h['cards:addTags']([c.id], ['extra'])
    h['cards:removeTags']([c.id], ['FORMULA'])
    expect(tagsOf(c.id)).toEqual(['Ch-4', 'extra'])
    expect(h['tags:list']()).toEqual([
      { tag: 'Ch-4', count: 1 },
      { tag: 'extra', count: 1 }
    ])
  })
})
