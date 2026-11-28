import { describe, expect, it } from 'vitest'
import { parse, toPlainText } from '@shared/richText'
import type { ExistingCards } from '../plan'
import { inspectPackageMedia, type PackageImages } from './media'
import { PNG, SVG, basic, card, cloze, contents, mediaFile, sha } from './fixtures.test-helpers'
import { PACKAGE_FIELD_MAX_CHARS, PACKAGE_IMPORT_MAX_CARDS, PACKAGE_SKIP_MESSAGES, buildPackagePlan, defaultMapping } from './plan'
import { PackageError, type PackageContents, type PackageNote } from './types'

const empty: ExistingCards = { decks: [], questions: [] }
const noImages: PackageImages = new Map()
const note = (id: number, fields: string[], over: Partial<PackageNote> = {}): PackageNote => ({ id, guid: `guid-${id}`, noteTypeId: basic.id, fields, tags: [], ...over })
const plan = (c: PackageContents, opts = {}, existing = empty, images = noImages) => buildPackagePlan(c, opts, existing, images)

describe('buildPackagePlan: mappings and templates', () => {
  it('defaults to the first field as question and the second as answer', () => {
    expect(defaultMapping(basic)).toEqual({ question: 0, answer: 1 })
    expect(defaultMapping({ ...basic, fieldNames: ['Only'] })).toEqual({ question: 0, answer: 0 })
  })

  it('plans a two-template note as one free card from template 0 and skips its reverse card', () => {
    const c0 = card(1, 0)
    const c = contents({ notes: [note(1, ['Front text', 'Back text'])], cards: [card(1, 1), c0] })
    const p = plan(c)
    expect(p.cards).toHaveLength(1)
    expect(p.cards[0]).toMatchObject({ question: 'Front text', answer: 'Back text', source: { cardId: c0.id, ord: 0 } })
    expect(p.toImport).toBe(1)
    expect(p.skippedCards).toEqual({ reverse: 1, extraTemplates: 0 })
    const swapped = plan(c, { mappings: { [basic.id]: { question: 1, answer: 0 } } })
    expect(swapped.cards[0]).toMatchObject({ question: 'Back text', answer: 'Front text' })
    expect(swapped.noteTypes.find((n) => n.id === basic.id)?.mapping).toEqual({ question: 1, answer: 0 })
  })

  it('skips a note with only a reverse card, counts templates 2+, and skips notes without cards', () => {
    const c = contents({
      notes: [note(1, ['Q1', 'A1']), note(2, ['Q2', 'A2']), note(3, ['Q3', 'A3']), note(4, ['Q4', 'A4'])],
      cards: [card(1, 0), card(2, 1), card(3, 0), card(3, 1), card(3, 2), card(4, 2)]
    })
    const p = plan(c)
    expect(p.cards.map((x) => [x.question, x.answer])).toEqual([
      ['Q1', 'A1'],
      ['Q3', 'A3']
    ])
    expect(p.skipped).toMatchObject({ reverseOnly: 1, noCards: 1 })
    expect(p.skippedCards).toEqual({ reverse: 1, extraTemplates: 1 })
  })

  it('counts a second template-0 card of a damaged package with the further templates', () => {
    const first = card(1, 0)
    const p = plan(contents({ notes: [note(1, ['Q', 'A'])], cards: [card(1, 0), first].reverse() }))
    expect(p.cards).toHaveLength(1)
    expect(p.skippedCards).toEqual({ reverse: 0, extraTemplates: 1 })
  })

  it('counts skipped cards only for notes that are kept', () => {
    const existing: ExistingCards = { decks: [{ id: 'd', name: 'Default' }], questions: [{ deck_id: 'd', question: 'Dup' }] }
    const c = contents({ notes: [note(1, ['Dup', 'A']), note(2, ['', 'A'])], cards: [card(1, 0), card(1, 1), card(1, 2), card(2, 0), card(2, 2)] })
    const p = plan(c, {}, existing)
    expect(p.skipped).toMatchObject({ duplicate: 1, invalid: 1 })
    expect(p.skippedCards).toEqual({ reverse: 0, extraTemplates: 0 })
  })

  it('skips invalid notes and notes of a missing note type, and treats bad mapping indexes as empty fields', () => {
    const c = contents({
      notes: [note(1, ['', 'A']), note(2, ['Q', 'A'], { noteTypeId: 99 }), note(3, ['Q3', 'A3'])],
      cards: [card(1, 0), card(2, 0), card(3, 0)]
    })
    expect(plan(c).skipped).toMatchObject({ invalid: 1, missingNoteType: 1 })
    for (const answer of [0.5, -1, 7, Number.NaN, '1' as unknown as number]) {
      const p = plan(c, { mappings: { [basic.id]: { question: 0, answer } } })
      expect(p.cards).toEqual([])
      expect(p.skipped.invalid).toBe(2)
    }
  })

  it('skips a note with a field over the size cap as invalid', () => {
    const big = 'x'.repeat(PACKAGE_FIELD_MAX_CHARS + 1)
    const p = plan(contents({ notes: [note(1, ['Q', big]), note(2, [big, 'A'], { noteTypeId: basic.id })], cards: [card(1, 0), card(2, 0)] }))
    expect(p.cards).toEqual([])
    expect(p.skipped.invalid).toBe(2)
  })
})

describe('buildPackagePlan: cloze note types', () => {
  it('skips and counts cloze notes, with a message saying they aren’t supported', () => {
    const n = note(1, ['{{c1::Paris}} is the capital of {{c2::France}}', 'Europe'], { noteTypeId: cloze.id })
    const p = plan(contents({ notes: [n, note(2, ['Q', 'A'])], cards: [card(1, 0), card(1, 1), card(2, 0)] }))
    expect(p.cards.map((x) => x.question)).toEqual(['Q'])
    expect(p.skipped.cloze).toBe(1)
    expect(p.toImport).toBe(1)
    expect(p.skipReasons).toContainEqual({ reason: 'cloze', count: 1, unit: 'notes', message: PACKAGE_SKIP_MESSAGES.cloze })
    expect(p.noteTypes.find((t) => t.id === cloze.id)).toMatchObject({ notes: 1, plannedNotes: 0, sample: null, skipped: [{ reason: 'cloze', count: 1, unit: 'notes' }] })
  })

  it('says what is skipped without naming another app', () => {
    for (const m of Object.values(PACKAGE_SKIP_MESSAGES)) expect(m).not.toMatch(/anki/i)
    expect(PACKAGE_SKIP_MESSAGES.cloze).toMatch(/aren’t supported/)
    expect(PACKAGE_SKIP_MESSAGES.reverse).toMatch(/aren’t supported/)
    expect(PACKAGE_SKIP_MESSAGES.reverseOnly).toMatch(/aren’t supported/)
  })
})

describe('buildPackagePlan: text and media', () => {
  it('converts fields, links images and counts sounds', async () => {
    const c = contents({
      media: [mediaFile('0', 'a.png', PNG)],
      notes: [note(1, ['<b>Water</b> is H<sub>2</sub>O \\(x^2\\) <img src="a.png"> [sound:a.mp3]', 'Answer'])],
      cards: [card(1, 0)]
    })
    const p = plan(c, {}, empty, await inspectPackageMedia(c))
    const hash = sha(PNG)
    expect(p.cards[0].question).toBe(`**Water** is H2O $x^2$ ![](media:${hash})`)
    expect(p.cards[0].images).toEqual([hash])
    expect(p.images).toEqual([{ name: 'a.png', index: '0', bytes: PNG.byteLength, hash, mime: 'image/png' }])
    expect(p.media).toMatchObject({ images: 1, sounds: 1, tooLarge: 0, unsupported: 0, missing: 0 })
  })

  it('plans a note with 20,000 distinct images in linear time', async () => {
    const n = 20_000
    const media = Array.from({ length: n }, (_, i) => mediaFile(String(i), `${i}.png`, new Uint8Array([...PNG, i & 255, (i >> 8) & 255, (i >> 16) & 255])))
    const field = media.map((m) => `<img src="${m.name}">`).join('')
    const c = contents({ notes: [note(1, ['Q', field])], cards: [card(1, 0)], media })
    const images = await inspectPackageMedia(c)
    // CPU time of the plan alone, which other processes competing for the CPU barely change, unlike wall time (about
    // 5x longer with four full suites running at once, load average 16 on 4 cores). Measured: about 180 ms alone,
    // about 230 ms with four suites at once. A per-image scan of the inspected images would be quadratic: about 2 s
    // or more of CPU for 20,000.
    const cpu = process.cpuUsage()
    const p = plan(c, {}, empty, images)
    const { user, system } = process.cpuUsage(cpu)
    expect((user + system) / 1000).toBeLessThan(1000)
    expect(p.images).toHaveLength(n)
    expect(p.cards[0].images).toHaveLength(n)
  })

  it('leaves out images it can not keep and counts them by reason', async () => {
    const c = contents({
      media: [mediaFile('0', 'big.png', PNG, { size: 6 * 1024 * 1024 }), mediaFile('1', 'v.svg', SVG)],
      notes: [note(1, ['Q <img src="big.png"> <img src="v.svg"> <img src="gone.png">', 'A'])],
      cards: [card(1, 0)]
    })
    const p = plan(c, {}, empty, await inspectPackageMedia(c))
    expect(p.cards[0].question).toBe('Q')
    expect(p.images).toEqual([])
    expect(p.media).toMatchObject({ images: 0, tooLarge: 1, unsupported: 1, missing: 1 })
  })

  it('plans only text the parser reads back as converted, with no markup', () => {
    const c = contents({
      notes: [note(1, ['Costs $5 &amp; 2*3*4 <span>x</span>', 'H<b>2</b>O<div>- line</div>'])],
      cards: [card(1, 0)]
    })
    const p = plan(c)
    const { question, answer } = p.cards[0]
    expect(toPlainText(question)).toBe('Costs $5 & 2*3*4 x')
    expect(toPlainText(answer)).toBe('H2O\n- line')
    expect(parse(answer).every((b) => b.type === 'paragraph')).toBe(true)
    expect(p.media.formattingDropped).toBe(1)
  })

  it('never throws anything but a PackageError on hostile fields', () => {
    const hostile = [
      '<b>'.repeat(5000) + 'x',
      '<b>x '.repeat(20000),
      '<i>y '.repeat(4000),
      '<b><i></b>'.repeat(5000),
      '\\('.repeat(20000),
      '<script></script>'.repeat(5000),
      '<img'.repeat(20000),
      '[sound:'.repeat(20000),
      '&#xD800;&#55296;' + '<'.repeat(20000)
    ]
    const notes = hostile.map((h, i) => note(i + 1, [`Q${i} ${h}`, h]))
    const p = plan(contents({ notes, cards: notes.map((n) => card(n.id, 0)) }))
    expect(p.cards.length + p.skipped.invalid).toBe(hostile.length)
    for (const x of p.cards) expect(x.question).not.toMatch(/[\uD800-\uDFFF](?![\uDC00-\uDFFF])/)
  })
})

describe('buildPackagePlan: decks, tags and suspension', () => {
  it('targets nested decks, keeps valid tags and plans suspended cards', () => {
    const long = 'x'.repeat(41)
    const c = contents({
      decks: [
        { id: 1, name: 'Default', filtered: false },
        { id: 5, name: 'Bio::Cells', filtered: false },
        { id: 6, name: 'Cram', filtered: true }
      ],
      notes: [note(1, ['Q', 'A'], { tags: ['ch4', 'exam::1', long] }), note(2, ['Q2', 'A2'])],
      cards: [card(1, 0, { deckId: 5, queue: -1 }), card(2, 0, { deckId: 6, originalDeckId: 5 })]
    })
    const p = plan(c)
    expect(p.cards[0]).toMatchObject({ deckId: null, deckName: 'Bio / Cells', newDeck: { parentId: null, names: ['Bio', 'Cells'] }, tags: ['ch4', 'exam::1'], suspended: 'user' })
    expect(p.cards[1]).toMatchObject({ deckName: 'Bio / Cells', suspended: null })
    expect(p.newDecks).toEqual(['Bio', 'Bio / Cells'])
    expect(p.tags).toEqual({ distinct: 2, dropped: 1 })
    expect(p.suspended).toBe(1)
  })

  it('uses existing decks and the fallback deck for a deck missing from the package', () => {
    const existing: ExistingCards = { decks: [{ id: 'bio', name: 'bio' }, { id: 'cells', name: 'Cells', parent_id: 'bio' }, { id: 'inbox', name: 'Inbox' }], questions: [] }
    const c = contents({ decks: [{ id: 5, name: 'Bio::Cells', filtered: false }], notes: [note(1, ['Q', 'A']), note(2, ['Q2', 'A2'])], cards: [card(1, 0, { deckId: 5 }), card(2, 0, { deckId: 77 })] })
    const without = plan(c, {}, existing)
    expect(without.cards[0]).toMatchObject({ deckId: 'cells', deckName: 'bio / Cells' })
    expect(without.needsFallback).toBe(true)
    const withFallback = plan(c, { fallbackDeckId: 'inbox' }, existing)
    expect(withFallback.cards[1]).toMatchObject({ deckId: 'inbox', deckName: 'Inbox' })
    expect(withFallback.needsFallback).toBe(false)
  })
})

describe('buildPackagePlan: duplicates', () => {
  it('skips a note whose question exists in the target deck or earlier in the package', () => {
    const existing: ExistingCards = { decks: [{ id: 'd', name: 'Default' }], questions: [{ deck_id: 'd', question: 'what is  ATP?' }] }
    const c = contents({
      notes: [note(1, ['What is ATP?', 'Energy']), note(2, ['Energy carrier', 'What is ATP?']), note(3, ['new', 'A']), note(4, ['New', 'B'])],
      cards: [card(1, 0), card(2, 0), card(3, 0), card(4, 0)]
    })
    const p = plan(c, {}, existing)
    expect(p.skipped.duplicate).toBe(2)
    expect(p.cards.map((n) => n.question)).toEqual(['Energy carrier', 'new'])
  })
})

describe('buildPackagePlan: card identity and limits', () => {
  it('keeps the card’s note guid, ordinal, scheduling state and reviews, and drops the reverse card’s', () => {
    const c0 = card(1, 0, { type: 2, queue: 2, ivl: 12, due: 300, reps: 2, lapses: 0 })
    const c1 = card(1, 1)
    const reviews = [
      { id: 1_600_000_000_000, cardId: c0.id, ease: 3, type: 0, time: 4000 },
      { id: 1_600_100_000_000, cardId: c0.id, ease: 3, type: 1, time: 3000 }
    ]
    const p = plan(contents({ notes: [note(1, ['Q', 'A'])], cards: [c0, c1], reviews: [...reviews, { id: 5, cardId: c1.id, ease: 3, type: 1, time: 1 }] }))
    expect(p.cards[0]).toMatchObject({
      suspended: null,
      source: { guid: 'guid-1', noteId: 1, cardId: c0.id, ord: 0, queue: 2, type: 2, ivl: 12, due: 300, reps: 2, lapses: 0 },
      reviews
    })
    expect(p.history).toEqual({ cards: 1, reviews: 2 })
    expect(p).toMatchObject({ createdAt: 1_600_000_000, schedulerVersion: 2 })
  })

  it('refuses more cards than the limit instead of truncating', () => {
    const notes = Array.from({ length: PACKAGE_IMPORT_MAX_CARDS + 1 }, (_, i) => note(i + 1, [`Q${i}`, `A${i}`]))
    const cards = notes.map((x) => card(x.id, 0))
    const err = (() => {
      try {
        plan(contents({ notes, cards }))
      } catch (e) {
        return e
      }
    })()
    expect(err).toBeInstanceOf(PackageError)
    expect((err as PackageError).message).toMatch(/50,001 cards; at most 50,000/)
    expect(() => plan(contents({ notes: notes.slice(1), cards: cards.slice(1) }))).not.toThrow()
  })
})

describe('buildPackagePlan: summary', () => {
  it('summarises a mixed package per note type with samples and skip reasons', () => {
    const c = contents({
      notes: [
        note(1, ['Q1', 'A1'], { tags: ['b', 'A'] }),
        note(2, ['Q2', 'A2']),
        note(3, ['{{c1::x}} and {{c2::y}}', 'E'], { noteTypeId: cloze.id }),
        note(4, ['Q4', 'A4'], { noteTypeId: 404 })
      ],
      cards: [card(1, 0, { queue: -1 }), card(1, 1), card(2, 0), card(3, 0), card(3, 1), card(4, 0)]
    })
    const p = plan(c, { fallbackDeckId: null })
    expect(p.toImport).toBe(2)
    expect(p.skipped).toEqual({ cloze: 1, reverseOnly: 0, invalid: 0, duplicate: 0, missingNoteType: 1, noCards: 0 })
    expect(p.skipReasons.map((r) => [r.reason, r.count, r.unit])).toEqual([
      ['cloze', 1, 'notes'],
      ['missingNoteType', 1, 'notes'],
      ['reverse', 1, 'cards']
    ])
    expect(p.noteTypes.map((t) => [t.name, t.notes, t.plannedNotes, t.skipped.map((s) => s.reason)])).toEqual([
      [basic.name, 2, 2, ['reverse']],
      [cloze.name, 1, 0, ['cloze']]
    ])
    expect(p.noteTypes[0]).toMatchObject({ fieldNames: ['Front', 'Back'], mapping: { question: 0, answer: 1 } })
    expect(p.sample[0]).toEqual({ noteTypeName: basic.name, question: 'Q1', answer: 'A1', deckName: 'Default', tags: ['A', 'b'], suspended: true })
    expect(p.sample).toHaveLength(2)
  })
})
