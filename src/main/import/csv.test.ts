import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import { parseDelimited } from './delimited'
import { buildPlan } from './plan'

describe('toCsv', () => {
  it('quotes fields with commas, quotes and newlines', () => {
    const csv = toCsv([{ deck: 'Bio', question: 'Say "hi", twice?', answer: 'Line one\nLine two' }])
    expect(csv).toBe('﻿deck,question,answer,options\r\nBio,"Say ""hi"", twice?","Line one\nLine two",\r\n')
  })

  it('round-trips through the importer with the same decks, questions and answers', () => {
    const cards = Array.from({ length: 40 }, (_, i) => ({
      deck: i % 2 ? 'Biology::Cells' : 'Chemistry',
      question: `Question ${i}, with "quotes"?`,
      answer: `Answer ${i}\nwith a second line; and x < 3`
    }))
    const plan = buildPlan(parseDelimited(toCsv(cards)), {}, { decks: [], questions: [] })
    expect(plan.toImport).toBe(40)
    expect(plan.newDecks.sort()).toEqual(['Biology', 'Biology / Cells', 'Chemistry'])
    expect(plan.cards.map((c) => ({ deck: c.deckName.replace(' / ', '::'), question: c.question, answer: c.answer }))).toEqual(cards)
  })

  it('writes multiple-choice options one per line in the options cell', () => {
    const csv = toCsv([{ deck: 'Space', question: 'Largest planet?', answer: 'Jupiter', options: ['Mars', 'Venus', 'Jupiter'] }])
    expect(csv).toBe('﻿deck,question,answer,options\r\nSpace,Largest planet?,Jupiter,"Mars\nVenus\nJupiter"\r\n')
    const [, row] = parseDelimited(csv).rows
    expect(row.fields[3]).toBe('Mars\nVenus\nJupiter')
    expect(row.fields[2]).toBe('Jupiter')
  })

  it('round-trips multiple-choice and free-text cards, with LF or CRLF line ends', () => {
    const csv = toCsv([
      { deck: 'Space', question: 'Largest planet?', answer: 'Jupiter', options: ['Mars', 'Venus', 'Jupiter'] },
      { deck: 'Space', question: 'Why is Mars red?', answer: 'Iron oxide, "rust"' }
    ])
    for (const text of [csv, csv.replace(/\r\n/g, '\n'), csv.replace(/\r?\n/g, '\r\n')]) {
      const plan = buildPlan(parseDelimited(text), {}, { decks: [], questions: [] })
      expect(plan.mapping.options).toBe(3)
      expect(plan.toImport).toBe(2)
      expect(plan.cards.map((c) => ({ question: c.question, answer: c.answer, mcq: c.mcq }))).toEqual([
        { question: 'Largest planet?', answer: 'Jupiter', mcq: { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 } },
        { question: 'Why is Mars red?', answer: 'Iron oxide, "rust"', mcq: undefined }
      ])
    }
  })

  it('adds a space-separated tags column only when some card has tags', () => {
    expect(toCsv([{ deck: 'Bio', question: 'Q?', answer: 'A', tags: [] }])).toBe('﻿deck,question,answer,options\r\nBio,Q?,A,\r\n')
    const csv = toCsv([
      { deck: 'Bio', question: 'Q1?', answer: 'A one', tags: ['Ch-4', 'formula'] },
      { deck: 'Bio', question: 'Q2?', answer: 'A two' }
    ])
    expect(csv).toBe('﻿deck,question,answer,options,tags\r\nBio,Q1?,A one,,Ch-4 formula\r\nBio,Q2?,A two,,\r\n')
    const plan = buildPlan(parseDelimited(csv), {}, { decks: [], questions: [] })
    expect(plan.mapping.tags).toBe(4)
    expect(plan.cards.map((c) => c.tags)).toEqual([['Ch-4', 'formula'], []])
  })
})

