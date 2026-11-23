import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'
import { parseDelimited } from './delimited'
import { buildPlan } from './plan'

describe('toCsv', () => {
  it('quotes fields with commas, quotes and newlines', () => {
    const csv = toCsv([{ deck: 'Bio', question: 'Say "hi", twice?', answer: 'Line one\nLine two' }])
    expect(csv).toBe('﻿deck,question,answer\r\nBio,"Say ""hi"", twice?","Line one\nLine two"\r\n')
  })

  it('round-trips through the importer with the same decks, questions and answers', () => {
    const cards = Array.from({ length: 40 }, (_, i) => ({
      deck: i % 2 ? 'Biology::Cells' : 'Chemistry',
      question: `Question ${i}, with "quotes"?`,
      answer: `Answer ${i}\nwith a second line; and x < 3`
    }))
    const plan = buildPlan(parseDelimited(toCsv(cards)), {}, { decks: [], questions: [] })
    expect(plan.toImport).toBe(40)
    expect(plan.newDecks.sort()).toEqual(['Biology::Cells', 'Chemistry'])
    expect(plan.cards.map((c) => ({ deck: c.deckName, question: c.question, answer: c.answer }))).toEqual(cards)
  })
})
