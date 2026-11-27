// In-memory PackageContents for planner tests (no package file needed).
import { createHash } from 'node:crypto'
import { PackageError, type PackageCard, type PackageContents, type PackageMedia, type PackageNoteType } from './types'

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
export const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
export const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex')

export const basic: PackageNoteType = {
  id: 1,
  name: 'Basic (and reversed card)',
  isCloze: false,
  fieldNames: ['Front', 'Back'],
  templateCount: 2,
  templates: [
    { name: 'Card 1', front: '{{Front}}', back: '{{Back}}' },
    { name: 'Card 2', front: '{{Back}}', back: '{{Front}}' }
  ]
}
export const cloze: PackageNoteType = {
  id: 2,
  name: 'Cloze',
  isCloze: true,
  fieldNames: ['Text', 'Back Extra'],
  templateCount: 1,
  templates: [{ name: 'Cloze', front: '{{cloze:Text}}', back: '{{cloze:Text}}' }]
}

export function mediaFile(index: string, name: string, bytes: Uint8Array, opts: { size?: number; fail?: PackageError } = {}): PackageMedia & { reads: number } {
  const m = {
    index,
    name,
    size: opts.size ?? bytes.byteLength,
    reads: 0,
    async read() {
      m.reads++
      if (opts.fail) throw opts.fail
      return bytes
    }
  }
  return m
}

let nextCard = 1000
export function card(noteId: number, ord: number, extra: Partial<PackageCard> = {}): PackageCard {
  return { id: nextCard++, noteId, deckId: 1, originalDeckId: 0, ord, queue: 0, type: 0, ivl: 0, due: 0, reps: 0, lapses: 0, ...extra }
}

export function contents(over: Partial<PackageContents> = {}): PackageContents {
  return {
    format: 'legacy',
    schedulerVersion: 2,
    createdAt: 1_600_000_000,
    noteTypes: [basic, cloze],
    decks: [{ id: 1, name: 'Default', filtered: false }],
    notes: [],
    cards: [],
    reviews: [],
    media: [],
    missingMedia: [],
    ...over
  }
}
