import { describe, expect, it } from 'vitest'
import { mergeTags, normaliseTags, parseTags, readTagText, sameTag, sortTags, TAG_MAX_CHARS, tagKey, TagError, tagProblem, TAGS_PER_CARD_MAX } from './tags'

const many = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`)

describe('normaliseTags', () => {
  it('drops case-insensitive duplicates keeping the first spelling and order', () => {
    expect(normaliseTags(['Ch-4', 'formula', 'ch-4'])).toEqual(['Ch-4', 'formula'])
  })

  it('trims entries and ignores blanks', () => {
    expect(normaliseTags(['  a ', '', '   ', 'b'])).toEqual(['a', 'b'])
  })

  it('keeps :: and other separators as literal text', () => {
    expect(normaliseTags(['bio::cells', 'bio'])).toEqual(['bio::cells', 'bio'])
  })

  it('refuses a tag containing whitespace', () => {
    expect(() => normaliseTags(['chapter 4'])).toThrow(TagError)
    expect(() => normaliseTags(['chapter 4'])).toThrow('Tags can’t contain spaces: “chapter 4”')
  })

  it(`refuses a tag longer than ${TAG_MAX_CHARS} characters, counting code points`, () => {
    expect(normaliseTags(['x'.repeat(TAG_MAX_CHARS)])).toHaveLength(1)
    expect(normaliseTags(['😀'.repeat(TAG_MAX_CHARS)])).toHaveLength(1)
    expect(() => normaliseTags(['x'.repeat(TAG_MAX_CHARS + 1)])).toThrow(`Tags can be at most ${TAG_MAX_CHARS} characters`)
  })

  it(`refuses more than ${TAGS_PER_CARD_MAX} tags unless max is raised`, () => {
    expect(normaliseTags(many(TAGS_PER_CARD_MAX))).toHaveLength(TAGS_PER_CARD_MAX)
    expect(() => normaliseTags(many(TAGS_PER_CARD_MAX + 1))).toThrow(`A card can have at most ${TAGS_PER_CARD_MAX} tags (this would give it 21)`)
    expect(normaliseTags(many(30), { max: Infinity })).toHaveLength(30)
  })

  it('counts tags after duplicates are dropped', () => {
    expect(normaliseTags([...many(TAGS_PER_CARD_MAX), 'T0', 't1'])).toHaveLength(TAGS_PER_CARD_MAX)
  })
})

describe('parseTags', () => {
  it('splits on any whitespace', () => {
    expect(parseTags('  bio::cells \t formula\nCh-4  ch-4 ')).toEqual(['bio::cells', 'formula', 'Ch-4'])
    expect(parseTags('')).toEqual([])
  })

  it('applies the same limits', () => {
    expect(() => parseTags(many(21).join(' '))).toThrow(TagError)
  })
})

describe('tagKey, sameTag and sortTags', () => {
  it('folds ASCII letters only, as SQLite lower() does', () => {
    expect(tagKey('Ch-4')).toBe('ch-4')
    expect(tagKey('Étude')).toBe('Étude')
    expect(sameTag('FORMULA', 'formula')).toBe(true)
    expect(sameTag('Étude', 'étude')).toBe(false)
  })

  it('sorts case-insensitively, ties by code unit, without changing the input', () => {
    const input = ['formula', 'Ch-4', 'b', 'B']
    expect(sortTags(input)).toEqual(['B', 'b', 'Ch-4', 'formula'])
    expect(input).toEqual(['formula', 'Ch-4', 'b', 'B'])
  })
})

describe('tagProblem', () => {
  it('returns the readable error or null', () => {
    expect(tagProblem(['ok'])).toBeNull()
    expect(tagProblem(['a b'])).toBe('Tags can’t contain spaces: “a b”')
  })
})

describe('readTagText', () => {
  it('gives the cleaned tags, or the problem and no tags', () => {
    expect(readTagText('  bio  Bio ch-4 ')).toEqual({ tags: ['bio', 'ch-4'], problem: null })
    expect(readTagText('')).toEqual({ tags: [], problem: null })
    expect(readTagText(`ok ${'x'.repeat(41)}`)).toEqual({ tags: null, problem: expect.stringMatching(/at most 40 characters/) })
    expect(readTagText(many(21).join(' '))).toEqual({ tags: null, problem: expect.stringMatching(/at most 20 tags/) })
  })
})

describe('mergeTags', () => {
  it('keeps existing spellings and appends new tags', () => {
    expect(mergeTags(['Formula'], ['formula', 'ch-4'])).toEqual(['Formula', 'ch-4'])
  })

  it(`refuses a result over ${TAGS_PER_CARD_MAX} tags`, () => {
    expect(() => mergeTags(many(19), ['x', 'y'])).toThrow(`A card can have at most ${TAGS_PER_CARD_MAX} tags (this would give it 21)`)
    expect(mergeTags(many(19), ['x', 'T0'])).toHaveLength(20)
  })
})
