import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { validateCheckSet } from '@shared/checkSet'
import { sampleCheckSet } from '../testing/helpers'
import { flattenCards, loadTemplate, solarSystemTemplatePath, validateTemplate } from './template'

function minimal(overrides: Record<string, unknown> = {}) {
  const cs = {
    ...sampleCheckSet(),
    test_answers: [
      { answer: 'a', expected: 'correct', category: 'paraphrase' },
      { answer: 'b', expected: 'wrong', category: 'misconception' },
      { answer: 'c', expected: 'wrong', category: 'incomplete' }
    ]
  }
  return {
    format_version: 1,
    id: 't',
    name: 'T',
    deck: {
      name: 'Root',
      children: [
        { name: 'A', cards: [{ id: 'c1', question: 'Q1?', answer: 'A1', check_set: cs }] },
        { name: 'B', cards: [{ id: 'c2', question: 'Q2?', answer: 'A2', check_set: cs }] }
      ]
    },
    ...overrides
  }
}

describe('validateTemplate', () => {
  it('accepts a valid template and flattens cards with deck paths', () => {
    const v = validateTemplate(minimal())
    expect(v.ok, !v.ok ? v.errors.join('; ') : '').toBe(true)
    if (!v.ok) return
    expect(flattenCards(v.value).map((c) => [c.id, c.deckPath])).toEqual([
      ['c1', ['Root', 'A']],
      ['c2', ['Root', 'B']]
    ])
  })

  it('rejects an unsupported format version', () => {
    const v = validateTemplate(minimal({ format_version: 2 }))
    expect(v.ok).toBe(false)
    if (!v.ok) expect(v.errors[0]).toMatch(/format_version 2/)
  })

  it('rejects deck names that differ only in case', () => {
    const t = minimal()
    t.deck.children[1].name = ' a '
    const v = validateTemplate(t)
    expect(v.ok).toBe(false)
    if (!v.ok) expect(v.errors.join('\n')).toMatch(/duplicate deck name/)
  })

  it('rejects duplicate card ids', () => {
    const t = minimal()
    t.deck.children[1].cards![0].id = 'c1'
    const v = validateTemplate(t)
    expect(v.ok).toBe(false)
    if (!v.ok) expect(v.errors.join('\n')).toMatch(/duplicate card id "c1"/)
  })

  it('names the card whose check set is invalid', () => {
    const t = minimal()
    const cs = t.deck.children[0].cards![0].check_set as any
    t.deck.children[0].cards![0].check_set = { ...cs, rule: { groups: [{ any_of: ['nope'] }] } }
    t.deck.children[1].cards![0].check_set = { ...cs, test_answers: cs.test_answers.filter((a: any) => a.category !== 'misconception').concat([{ answer: 'd', expected: 'correct', category: 'paraphrase' }]) }
    const v = validateTemplate(t)
    expect(v.ok).toBe(false)
    if (!v.ok) {
      const all = v.errors.join('\n')
      expect(all).toMatch(/card "c1": rule references "nope"/)
      expect(all).toMatch(/card "c2": test_answers needs a wrong answer containing a misconception/)
    }
  })
})

describe('bundled Solar System template', () => {
  const t = loadTemplate(solarSystemTemplatePath())
  const cards = flattenCards(t)

  it('has the Solar System deck tree', () => {
    expect(t.deck.name).toBe('Solar System')
    expect(t.deck.children.map((d) => d.name)).toEqual(['Planets', 'Moons', 'Sun & Small Bodies'])
    for (const d of t.deck.children) expect(d.cards.length).toBeGreaterThan(0)
  })

  it('every card check set passes validateCheckSet (seeded-test-answer rules included)', () => {
    const raw = JSON.parse(readFileSync(solarSystemTemplatePath(), 'utf8'))
    const rawCards = (raw.deck.children as { cards: { id: string; check_set: unknown }[] }[]).flatMap((d) => d.cards)
    expect(rawCards.length).toBe(cards.length)
    for (const c of rawCards) {
      const r = validateCheckSet(c.check_set, { generated: true })
      expect(r.ok, `${c.id}: ${!r.ok && r.errors.join('; ')}`).toBe(true)
    }
  })

  it('has about 30 cards', () => {
    expect(cards.length).toBeGreaterThanOrEqual(25)
    expect(cards.length).toBeLessThanOrEqual(35)
  })

  it.each(cards.map((c) => [c.id, c] as const))('%s has 3 to 5 test answers including a paraphrase and a misconception', (_id, c) => {
    const ta = c.check_set.test_answers
    expect(ta.length).toBeGreaterThanOrEqual(3)
    expect(ta.length).toBeLessThanOrEqual(5)
    expect(ta.some((a) => a.category === 'paraphrase' && a.expected === 'correct')).toBe(true)
    expect(ta.some((a) => a.category === 'misconception' && a.expected === 'wrong')).toBe(true)
  })
})
