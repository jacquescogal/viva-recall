import { describe, expect, it } from 'vitest'
import { parseDelimited } from './delimited'

describe('parseDelimited', () => {
  it('strips an Excel byte-order mark so the first header reads cleanly', () => {
    const f = parseDelimited('﻿question,answer\r\nWhat is ATP?,Energy currency\r\n')
    expect(f.rows[0].fields).toEqual(['question', 'answer'])
    expect(f.delimiter).toBe(',')
    expect(f.anki).toBeNull()
  })

  it('detects semicolons', () => {
    const f = parseDelimited('Frage;Antwort\nWas ist ATP?;Energiewährung, kurz gesagt\n')
    expect(f.delimiter).toBe(';')
    expect(f.rows[1].fields).toEqual(['Was ist ATP?', 'Energiewährung, kurz gesagt'])
  })

  it('reads quoted fields spanning lines with doubled quotes, and tracks line numbers', () => {
    const text = 'q,a\n"What does a mitochondrion do?","Makes ATP.\nVia ""respiration""."\n\nNext,One\n'
    const f = parseDelimited(text)
    expect(f.rows).toHaveLength(3)
    expect(f.rows[1].fields[1]).toBe('Makes ATP.\nVia "respiration".')
    expect(f.rows.map((r) => r.line)).toEqual([1, 2, 5])
  })

  it('prefers tab over comma for a headerless Anki export whose answers contain commas', () => {
    const f = parseDelimited('What is ATP?\tEnergy, for cells\nWhat is DNA?\tGenes, mostly\n')
    expect(f.delimiter).toBe('\t')
    expect(f.rows[0].fields).toEqual(['What is ATP?', 'Energy, for cells'])
  })

  it('reads Anki 2.1.55+ header lines as metadata with 0-based columns', () => {
    const text = [
      '#separator:tab',
      '#html:true',
      '#notetype column:1',
      '#deck column:2',
      '#tags column:5',
      '#guid column:6',
      '#future thing:whatever',
      'Basic\tBiology::Cells\tWhat is ATP?\tEnergy currency\tbio\tabc123'
    ].join('\n')
    const f = parseDelimited(text)
    expect(f.delimiter).toBe('\t')
    expect(f.anki).toEqual({ html: true, notetypeCol: 0, deckCol: 1, tagsCol: 4, guidCol: 5 })
    expect(f.rows).toEqual([{ line: 8, fields: ['Basic', 'Biology::Cells', 'What is ATP?', 'Energy currency', 'bio', 'abc123'] }])
  })

  it('accepts separator names in any case and literal characters', () => {
    expect(parseDelimited('#separator:Comma\na,b\n').delimiter).toBe(',')
    expect(parseDelimited('#separator:|\na|b\n').rows[0].fields).toEqual(['a', 'b'])
  })

  it('reads #columns names with the file separator', () => {
    const f = parseDelimited('#separator:semicolon\n#columns:Front;Back\nq;a\n')
    expect(f.anki?.columns).toEqual(['Front', 'Back'])
  })

  it('does not treat a question starting with # as a header when it has no colon key', () => {
    const f = parseDelimited('#1 rule of thumb?,Measure twice\n')
    expect(f.anki).toBeNull()
    expect(f.rows).toHaveLength(1)
  })

  it('refuses files over 5 MB', () => {
    expect(() => parseDelimited('a,b\n'.repeat(1_400_000))).toThrow('This file is larger than 5 MB. Split it and import each part.')
  })
})
