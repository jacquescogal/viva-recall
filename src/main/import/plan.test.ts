import { describe, expect, it } from 'vitest'
import { parseDelimited } from './delimited'
import { buildPlan, type ExistingCards } from './plan'

const empty: ExistingCards = { decks: [], questions: [] }
const plan = (text: string, opts = {}, existing = empty) => buildPlan(parseDelimited(text), opts, existing)

describe('buildPlan: mapping', () => {
  it('recognises Deck,Front,Back headers', () => {
    const p = plan('Deck,Front,Back\nBio,What is ATP?,Energy currency of the cell\n')
    expect(p.hasHeader).toBe(true)
    expect(p.mapping).toEqual({ question: 1, answer: 2, deck: 0 })
    expect(p.columns.map((c) => c.name)).toEqual(['Deck', 'Front', 'Back'])
    expect(p.sample[0]).toMatchObject({ question: 'What is ATP?', deckName: 'Bio', line: 2 })
  })

  it('defaults to columns 1 and 2 without a header, needing a fallback deck', () => {
    const p = plan('What is ATP?,Energy currency\n')
    expect(p.hasHeader).toBe(false)
    expect(p.mapping).toEqual({ question: 0, answer: 1, deck: null })
    expect(p.needsFallback).toBe(true)
  })

  it('applies a user mapping and header choice', () => {
    const p = plan('id,What is ATP?,Energy currency\n', { mapping: { question: 1, answer: 2, deck: null }, hasHeader: false })
    expect(p.sample[0]).toMatchObject({ question: 'What is ATP?', answer: 'Energy currency' })
  })

  it('maps Anki note fields around metadata columns', () => {
    const p = plan('#separator:tab\n#html:true\n#notetype column:1\n#deck column:2\nBasic\tBiology::Cells\tWhat is ATP?\t<b>Energy</b> currency\n')
    expect(p.anki).toBe(true)
    expect(p.mapping).toEqual({ question: 2, answer: 3, deck: 1 })
    expect(p.columns[0].metadata).toBe(true)
    expect(p.columns[3].example).toBe('Energy currency')
    expect(p.sample[0]).toEqual({ line: 5, question: 'What is ATP?', answer: 'Energy currency', deckName: 'Biology / Cells' })
    expect(p.newDecks).toEqual(['Biology', 'Biology / Cells'])
  })
})

describe('buildPlan: decks', () => {
  const bio: ExistingCards = { decks: [{ id: 'd1', name: 'Biology' }], questions: [] }

  it('matches an existing deck by the unique-name rule', () => {
    const p = plan('deck,question,answer\n biology ,What is ATP?,Energy currency\n', {}, bio)
    expect(p.newDecks).toEqual([])
    expect(p.cards[0]).toMatchObject({ deckId: 'd1', deckName: 'Biology' })
  })

  it('lists every new level of an Anki path by its full path, parents first, once each', () => {
    const p = plan('deck,question,answer\nBiology::Cells,Q1,A one\nbiology :: cells,Q2,A two\nBiology::Cells::Organelles,Q3,A three\n')
    expect(p.newDecks).toEqual(['Biology', 'Biology / Cells', 'Biology / Cells / Organelles'])
    expect(p.cards.map((c) => c.deckName)).toEqual(['Biology / Cells', 'Biology / Cells', 'Biology / Cells / Organelles'])
    expect(p.cards[0]).toMatchObject({ deckId: null, newDeck: { parentId: null, names: ['Biology', 'Cells'] } })
    expect(p.cards[1].newDeck).toEqual({ parentId: null, names: ['Biology', 'Cells'] })
  })

  it('creates only the missing levels under an existing parent', () => {
    const p = plan('deck,question,answer\nbiology :: Cells,Q1,A one\n', {}, bio)
    expect(p.newDecks).toEqual(['Biology / Cells'])
    expect(p.cards[0]).toMatchObject({ deckId: null, deckName: 'Biology / Cells', newDeck: { parentId: 'd1', names: ['Cells'] } })
  })

  it('matches each level among the previous level’s subdecks only', () => {
    const existing: ExistingCards = {
      decks: [
        { id: 'd1', name: 'Biology', parent_id: null },
        { id: 'd2', name: 'Cells', parent_id: 'd1' },
        { id: 'd3', name: 'Cells', parent_id: null },
        { id: 'd4', name: 'Chemistry', parent_id: null }
      ],
      questions: []
    }
    const p = plan('deck,question,answer\nBIOLOGY::cells,Q1,A one\nCells,Q2,A two\nChemistry::Cells,Q3,A three\nBiology::Cells::Organelles,Q4,A four\n', {}, existing)
    expect(p.cards.map((c) => c.deckId)).toEqual(['d2', 'd3', null, null])
    expect(p.cards.map((c) => c.deckName)).toEqual(['Biology / Cells', 'Cells', 'Chemistry / Cells', 'Biology / Cells / Organelles'])
    expect(p.cards[3].newDeck).toEqual({ parentId: 'd2', names: ['Organelles'] })
    expect(p.newDecks).toEqual(['Chemistry / Cells', 'Biology / Cells / Organelles'])
  })

  it('ignores empty levels, and treats a path of only separators as blank', () => {
    const p = plan('deck,question,answer\n::Biology:: ::Cells::,Q1,A one\n:: ,Q2,A two\n', { fallbackDeckId: 'd1' }, bio)
    expect(p.cards[0]).toMatchObject({ deckName: 'Biology / Cells', newDeck: { parentId: 'd1', names: ['Cells'] } })
    expect(p.cards[1]).toMatchObject({ deckId: 'd1', deckName: 'Biology' })
  })

  it('skips a duplicate of a card already in an existing nested deck', () => {
    const existing: ExistingCards = {
      decks: [
        { id: 'd1', name: 'Biology' },
        { id: 'd2', name: 'Cells', parent_id: 'd1' }
      ],
      questions: [{ deck_id: 'd2', question: 'What is ATP?' }]
    }
    const p = plan('deck,question,answer\nBiology::Cells,What is ATP?,Energy\nCells,What is ATP?,Energy\n', {}, existing)
    expect(p.skipped.duplicate).toBe(1)
    expect(p.cards[0]).toMatchObject({ deckName: 'Cells', newDeck: { parentId: null, names: ['Cells'] } })
  })

  it('sends rows without a deck to the fallback deck', () => {
    const p = plan('deck,question,answer\n,Q1,A one\nChem,Q2,A two\n', { fallbackDeckId: 'd1' }, bio)
    expect(p.needsFallback).toBe(false)
    expect(p.cards.map((c) => c.deckName)).toEqual(['Biology', 'Chem'])
  })
})

describe('buildPlan: skipping', () => {
  it('skips invalid rows with their line numbers, and cloze notes', () => {
    const p = plan('question,answer\nQ1,A1\n,No question\n"<img src=""x.png"">",Image only\nThe {{c1::nucleus}} holds DNA,\n', {})
    expect(p.toImport).toBe(1)
    expect(p.skipped).toEqual({ invalid: 2, cloze: 1, duplicate: 0 })
    expect(p.invalidLines).toEqual([3, 4])
  })

  it('skips cloze notes by notetype', () => {
    const p = plan('#separator:tab\n#notetype column:1\nCloze\tSome text\tExtra\nBasic\tQ\tA\n')
    expect(p.skipped.cloze).toBe(1)
    expect(p.toImport).toBe(1)
  })

  it('re-importing the same file gives nothing to import', () => {
    const file = 'question,answer\n' + Array.from({ length: 50 }, (_, i) => `Question ${i},Answer ${i}`).join('\n')
    const existing: ExistingCards = {
      decks: [{ id: 'd1', name: 'Biology' }],
      questions: Array.from({ length: 50 }, (_, i) => ({ deck_id: 'd1', question: `question  ${i}` }))
    }
    const p = plan(file, { fallbackDeckId: 'd1' }, existing)
    expect(p.toImport).toBe(0)
    expect(p.skipped.duplicate).toBe(50)
  })

  it('allows the same question in a different deck, but not twice in one file', () => {
    const existing: ExistingCards = {
      decks: [
        { id: 'd1', name: 'Biology' },
        { id: 'd2', name: 'Chemistry' }
      ],
      questions: [{ deck_id: 'd1', question: 'What is ATP?' }]
    }
    const p = plan('deck,question,answer\nChemistry,What is ATP?,A molecule\nChemistry,what is  ATP?,Again\n', {}, existing)
    expect(p.toImport).toBe(1)
    expect(p.skipped.duplicate).toBe(1)
  })

  it('reports the 312-row Anki file as 283 to import, 23 cloze and 6 duplicates', () => {
    const lines = ['#separator:tab', '#notetype column:1']
    for (let i = 0; i < 283; i++) lines.push(`Basic\tQuestion ${i}\tAnswer number ${i}`)
    for (let i = 0; i < 6; i++) lines.push(`Basic\tQuestion ${i}\tAnswer number ${i}`)
    for (let i = 0; i < 23; i++) lines.push(`Cloze\tThe {{c1::thing}} ${i}\t`)
    const p = plan(lines.join('\n'), { fallbackDeckId: 'd1' }, { decks: [{ id: 'd1', name: 'Bio' }], questions: [] })
    expect(p.toImport).toBe(283)
    expect(p.skipped).toEqual({ invalid: 0, cloze: 23, duplicate: 6 })
  })

  it('counts short answers and media removed among cards to import', () => {
    const p = plan('question,answer\nPowerhouse of the cell?,Mitochondria\nWhat is DNA?,Genetic material\nName it <img src="a.png">,The nucleus of the cell\n')
    expect(p.shortAnswers).toBe(2)
    expect(p.mediaRemoved).toBe(1)
  })

  it('refuses more than 5,000 data rows', () => {
    const file = 'question,answer\n' + Array.from({ length: 5001 }, (_, i) => `Q${i},A${i}`).join('\n')
    expect(() => plan(file)).toThrow('This file has more than 5,000 rows. Split it and import each part.')
    const ok = 'question,answer\n' + Array.from({ length: 5000 }, (_, i) => `Q${i},A${i}`).join('\n')
    expect(plan(ok).toImport).toBe(5000)
  })
})

describe('buildPlan: multiple-choice rows', () => {
  const HEAD = 'deck,question,answer,options\n'

  it('maps an options header and turns rows with options into multiple-choice cards', () => {
    const p = plan(HEAD + 'Space,Largest planet?,Jupiter,"Mars\nVenus\nJupiter"\nSpace,Why is Mars red?,Iron oxide,\n')
    expect(p.mapping).toEqual({ question: 1, answer: 2, deck: 0, options: 3 })
    expect(p.toImport).toBe(2)
    expect(p.cards[0].mcq).toEqual({ options: ['Mars', 'Venus', 'Jupiter'], correct: 2 })
    expect(p.cards[1].mcq).toBeUndefined()
    expect(p.sample[0].options).toEqual(['Mars', 'Venus', 'Jupiter'])
    expect('options' in p.sample[1]).toBe(false)
    expect(p.shortAnswers).toBe(1)
  })

  it('trims options and ignores blank lines', () => {
    const p = plan(HEAD + 'Space,Largest planet?,Jupiter,"  Mars \r\n\n\nVenus\nJupiter  \n"\n')
    expect(p.cards[0].mcq).toEqual({ options: ['Mars', 'Venus', 'Jupiter'], correct: 2 })
  })

  it('counts a row whose answer matches none of its options as invalid, with its line number', () => {
    const p = plan(HEAD + 'Space,Q1,Jupiter,"Mars\nJupiter"\nSpace,Largest planet?,Saturn,"Mars\nVenus\nJupiter"\nSpace,Q3,jupiter,"Mars\nJupiter"\n')
    expect(p.toImport).toBe(1)
    expect(p.skipped.invalid).toBe(2)
    expect(p.invalidLines).toEqual([4, 7])
  })

  it('counts rows whose options break the option rules as invalid', () => {
    const nine = Array.from({ length: 9 }, (_, i) => `O${i}`).join('\n')
    const p = plan(HEAD + 'S,One option,Mars,Mars\nS,Repeated,Mars,"Mars\nmars"\nS,Too many,O1,"' + nine + '"\n')
    expect(p.toImport).toBe(0)
    expect(p.skipped.invalid).toBe(3)
    expect(p.invalidLines).toEqual([2, 3, 5])
  })

  it('lets the user map or unmap the options column', () => {
    const file = 'q,a,choices\nLargest planet?,Jupiter,"Mars\nJupiter"\n'
    expect(plan(file, { hasHeader: true, mapping: { question: 0, answer: 1, deck: null } }).cards[0].mcq).toBeUndefined()
    expect(plan(file, { hasHeader: true, mapping: { question: 0, answer: 1, deck: null, options: 2 } }).cards[0].mcq).toEqual({ options: ['Mars', 'Jupiter'], correct: 1 })
    expect(plan(file, { hasHeader: true, mapping: { question: 0, answer: 1, deck: null, options: null } }).cards[0].mcq).toBeUndefined()
  })

  it('leaves files without an options column unchanged', () => {
    const p = plan('deck,question,answer\nBio,What is ATP?,"Energy\ncurrency"\n')
    expect(p.mapping).toEqual({ question: 1, answer: 2, deck: 0 })
    expect('options' in p.mapping).toBe(false)
    expect(p.cards[0].mcq).toBeUndefined()
    expect(p.sample[0]).toEqual({ line: 2, question: 'What is ATP?', answer: 'Energy\ncurrency', deckName: 'Bio' })
  })
})
