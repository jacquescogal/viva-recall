import { describe, expect, it } from 'vitest'
import { parseDelimited } from './delimited'
import { buildPlan, deckPathMap, rowTags, type ExistingCards } from './plan'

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
    expect(p.sample[0]).toEqual({ line: 5, question: 'What is ATP?', answer: 'Energy currency', deckName: 'Biology / Cells', tags: [] })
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
  it('skips invalid rows with their line numbers, and counts a cloze row on its own', () => {
    const p = plan('question,answer\nQ1,A1\n,No question\n"<img src=""x.png"">",Image only\nThe {{c1::nucleus}} holds DNA,\n', {})
    expect(p.toImport).toBe(1)
    expect(p.skipped).toEqual({ invalid: 2, duplicate: 0, cloze: 1 })
    expect(p.invalidLines).toEqual([3, 4])
  })

  it('counts a cloze-notetype row without gaps as cloze, not invalid', () => {
    const p = plan('#separator:tab\n#notetype column:1\nCloze\tSome text\tExtra\nBasic\tQ\tA\n')
    expect(p.skipped).toEqual({ invalid: 0, duplicate: 0, cloze: 1 })
    expect(p.invalidLines).toEqual([])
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

  it('reports the 312-row file as 283 cards to import, 6 duplicates and 23 cloze rows skipped', () => {
    const lines = ['#separator:tab', '#notetype column:1']
    for (let i = 0; i < 283; i++) lines.push(`Basic\tQuestion ${i}\tAnswer number ${i}`)
    for (let i = 0; i < 6; i++) lines.push(`Basic\tQuestion ${i}\tAnswer number ${i}`)
    for (let i = 0; i < 23; i++) lines.push(`Cloze\tThe {{c1::thing}} ${i}\t`)
    const p = plan(lines.join('\n'), { fallbackDeckId: 'd1' }, { decks: [{ id: 'd1', name: 'Bio' }], questions: [] })
    expect(p.toImport).toBe(283)
    expect(p.skipped).toEqual({ invalid: 0, duplicate: 6, cloze: 23 })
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
    expect(p.sample[0]).toEqual({ line: 2, question: 'What is ATP?', answer: 'Energy\ncurrency', deckName: 'Bio', tags: [] })
  })
})

describe('buildPlan: tags', () => {
  const long = 'x'.repeat(41)

  it('maps the tags column named by plain-text note export header lines, counting and showing its tags', () => {
    const p = plan('#separator:tab\n#html:true\n#deck column:1\n#tags column:4\nBiology\tWhat is ATP?\tEnergy currency\tbio ch-4\n')
    expect(p.mapping).toEqual({ question: 1, answer: 2, deck: 0, tags: 3 })
    expect(p.columns[3].metadata).toBe(false)
    expect(p.tags).toEqual({ distinct: 2, dropped: 0 })
    expect(p.sample[0].tags).toEqual(['bio', 'ch-4'])
    expect(p.cards[0].tags).toEqual(['bio', 'ch-4'])
  })

  it('keeps other metadata columns marked, and the tags column too once the user unmaps it', () => {
    const text = '#separator:tab\n#notetype column:1\n#tags column:4\nBasic\tQ one?\tAnswer one\tbio\n'
    const p = plan(text)
    expect(p.columns.map((c) => c.metadata)).toEqual([true, false, false, false])
    const off = plan(text, { mapping: { ...p.mapping, tags: null } })
    expect(off.columns[3].metadata).toBe(true)
    expect(off.cards[0].tags).toEqual([])
    expect(off.tags).toEqual({ distinct: 0, dropped: 0 })
  })

  it('recognises a Tags header and counts tags case-insensitively across rows', () => {
    const p = plan('Question,Answer,Tags\nQ1?,Answer one,Bio  ch-4\nQ2?,Answer two,bio formula\nQ3?,Answer three,\n')
    expect(p.mapping).toEqual({ question: 0, answer: 1, deck: null, tags: 2 })
    expect(p.tags).toEqual({ distinct: 3, dropped: 0 })
    expect(p.cards.map((c) => c.tags)).toEqual([['Bio', 'ch-4'], ['bio', 'formula'], []])
  })

  it('drops tags that break the rules, keeps the row, and counts only cards to import', () => {
    const p = plan(`question,answer,tags\nQ1?,Answer one,bio ${long}\nQ1?,Answer one,${long}\n`)
    expect(p.toImport).toBe(1)
    expect(p.skipped.duplicate).toBe(1)
    expect(p.cards[0].tags).toEqual(['bio'])
    expect(p.tags).toEqual({ distinct: 1, dropped: 1 })
  })

  it('applies a user tags mapping on a file without a tags header', () => {
    const p = plan('What is ATP?,Energy currency,bio\n', { mapping: { question: 0, answer: 1, deck: null, tags: 2 }, hasHeader: false })
    expect(p.sample[0].tags).toEqual(['bio'])
  })

  it('leaves the mapping of a file without a tags column unchanged', () => {
    expect(plan('deck,question,answer\nBio,Q?,Answer one\n').mapping).toEqual({ question: 1, answer: 2, deck: 0 })
  })
})

describe('rowTags', () => {
  it('splits on whitespace and keeps the first spelling of a repeated tag', () => {
    expect(rowTags('  bio  Ch-4 ch-4 bio::cells ')).toEqual({ tags: ['bio', 'Ch-4', 'bio::cells'], dropped: 0 })
  })

  it('drops a too-long tag but keeps the others', () => {
    expect(rowTags(`bio ${'x'.repeat(41)} ${'y'.repeat(40)}`)).toEqual({ tags: ['bio', 'y'.repeat(40)], dropped: 1 })
  })

  it('keeps the first 20 different tags and counts the rest as dropped', () => {
    const tags = Array.from({ length: 22 }, (_, i) => `t${i}`)
    expect(rowTags([...tags, 'T0'].join(' '))).toEqual({ tags: tags.slice(0, 20), dropped: 2 })
  })

  it('reads a blank cell as no tags', () => {
    expect(rowTags('   ')).toEqual({ tags: [], dropped: 0 })
  })
})

describe('buildPlan: cloze and reverse rows', () => {
  const bio: ExistingCards = { decks: [{ id: 'd1', name: 'Bio' }], questions: [] }
  const FILE = [
    '#separator:tab',
    '#html:true',
    '#notetype column:1',
    '#tags column:4',
    'Basic\tWhat is ATP?\tEnergy currency of the cell\tchem',
    'Cloze\tThe {{c1::<b>nucleus</b>}} holds {{c2::DNA::molecule}}\tSee chapter 2\tbio',
    'Basic (and reversed card)\tMitochondria\tPowerhouse of the cell\tbio',
    'Basic (optional reversed card)\tRibosome\tMakes proteins\t',
    'Irreversible reactions\tWhat is entropy?\tA measure of disorder\t',
    'Basic\tWhat is DNA?\tGenetic material\t'
  ].join('\n')

  it('imports a reversed-card row front to back and counts its reverse card; skips and counts cloze rows', () => {
    const p = plan(FILE, { fallbackDeckId: 'd1' }, bio)
    expect(p).toMatchObject({ toImport: 5, skipped: { invalid: 0, duplicate: 0, cloze: 1 }, skippedCards: { reverse: 2 } })
    expect(p.cards.map((c) => [c.question, c.answer])).toEqual([
      ['What is ATP?', 'Energy currency of the cell'],
      ['Mitochondria', 'Powerhouse of the cell'],
      ['Ribosome', 'Makes proteins'],
      ['What is entropy?', 'A measure of disorder'],
      ['What is DNA?', 'Genetic material']
    ])
    expect(p.invalidLines).toEqual([])
  })

  it('counts tags and short answers over the imported rows only', () => {
    const p = plan(FILE, { fallbackDeckId: 'd1' }, bio)
    expect(p.tags.distinct).toBe(2)
    expect(p.shortAnswers).toBe(2)
  })

  it('counts no reverse card for a reversed-card row that is invalid or a duplicate', () => {
    const file = '#separator:tab\n#notetype column:1\nBasic (and reversed card)\tQ1\t\nBasic (and reversed card)\tQ2\tA2\nBasic (and reversed card)\tq2\tA2 again\n'
    const p = plan(file, { fallbackDeckId: 'd1' }, bio)
    expect(p).toMatchObject({ toImport: 1, skipped: { invalid: 1, duplicate: 1, cloze: 0 }, skippedCards: { reverse: 1 } })
  })

  it('treats gap markup in the question or the answer as cloze without a notetype column', () => {
    const p = plan('question,answer\nName the {{c2::bone}},x\nWhich bone?,The {{c1::femur}}\nQ1,A1 and more\n', { fallbackDeckId: 'd1' }, bio)
    expect(p.skipped).toEqual({ invalid: 0, duplicate: 0, cloze: 2 })
    expect(p.toImport).toBe(1)
  })

  it('treats a cloze note type naming a reverse card as cloze', () => {
    const p = plan('#separator:tab\n#notetype column:1\nCloze (and reversed card)\tQ\tA\n', { fallbackDeckId: 'd1' }, bio)
    expect(p).toMatchObject({ toImport: 0, skipped: { cloze: 1 }, skippedCards: { reverse: 0 } })
  })

  it('without a notetype column, a two-column row is an ordinary card with no reverse', () => {
    const p = plan('front,back\nMitochondria,Powerhouse of the cell\n', { fallbackDeckId: 'd1' }, bio)
    expect(p.toImport).toBe(1)
    expect(p.skippedCards.reverse).toBe(0)
  })

  it('counts a malformed cloze passage as cloze, not invalid', () => {
    const p = plan('question,answer\nQ1,A1\nThe {{c1::nucleus holds DNA,\n', { fallbackDeckId: 'd1' }, bio)
    expect(p.skipped).toEqual({ invalid: 0, duplicate: 0, cloze: 1 })
    expect(p.invalidLines).toEqual([])
  })
})

describe('deckPathMap', () => {
  it('plans against a chain of 20,000 nested decks in under a second', () => {
    const decks = Array.from({ length: 20_000 }, (_, i) => ({ id: `d${i}`, name: `L${i}`, parent_id: i ? `d${i - 1}` : null }))
    // Deepest first, so no deck's parent has been seen before it.
    decks.reverse()
    const started = performance.now()
    const p = plan('What is ATP?,Energy currency\n', { fallbackDeckId: 'd19999' }, { decks, questions: [] })
    // Measured alone: about 35-60 ms. Rebuilding each path from the top would be quadratic (2e8 steps here).
    expect(performance.now() - started).toBeLessThan(1000)
    const levels = p.sample[0].deckName.split(' / ')
    expect(levels).toHaveLength(20_000)
    expect([levels[0], levels[19_999]]).toEqual(['L0', 'L19999'])
  })

  it('joins names from the top down and ends a path at a missing parent or before a repeat', () => {
    const paths = deckPathMap(
      [
        { id: 'c', name: 'Cells', parent_id: 'b' },
        { id: 'b', name: 'Bio', parent_id: null },
        { id: 'o', name: 'Orphan', parent_id: 'gone' },
        { id: 'x', name: 'X', parent_id: 'y' },
        { id: 'y', name: 'Y', parent_id: 'x' },
        { id: 'z', name: 'Z', parent_id: 'x' }
      ],
      '::'
    )
    expect(Object.fromEntries(paths)).toEqual({ c: 'Bio::Cells', b: 'Bio', o: 'Orphan', x: 'Y::X', y: 'X::Y', z: 'Y::X::Z' })
  })
})
