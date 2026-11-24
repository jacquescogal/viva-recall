/**
 * Bundled deck templates (deck-templates spec): a deck tree whose cards come with pre-generated
 * check sets and seeded test answers, so they can be seeded without calling the generator.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { validateCheckSet, type CheckSet } from '@shared/checkSet'

export const TEMPLATE_FORMAT_VERSION = 1

const RawCardSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/, 'card ids are lowercase letters, digits, - and _'),
  question: z.string().trim().min(1),
  answer: z.string().trim().min(1),
  /** Validated separately with validateCheckSet so errors can name the card. */
  check_set: z.unknown()
})

type RawDeck = { name: string; children?: RawDeck[]; cards?: z.infer<typeof RawCardSchema>[] }

const RawDeckSchema: z.ZodType<RawDeck> = z.lazy(() =>
  z.object({
    name: z.string().trim().min(1),
    children: z.array(RawDeckSchema).optional(),
    cards: z.array(RawCardSchema).optional()
  })
)

const RawTemplateSchema = z.object({
  format_version: z.number(),
  id: z.string().min(1),
  name: z.string().min(1),
  deck: RawDeckSchema
})

export type TemplateCard = { id: string; question: string; answer: string; check_set: CheckSet }
export type TemplateDeck = { name: string; children: TemplateDeck[]; cards: TemplateCard[] }
export type DeckTemplate = { format_version: typeof TEMPLATE_FORMAT_VERSION; id: string; name: string; deck: TemplateDeck }
/** A card with the names of its decks from the root down, e.g. ['Solar System', 'Planets']. */
export type FlatTemplateCard = TemplateCard & { deckPath: string[] }

export type TemplateValidation = { ok: true; value: DeckTemplate } | { ok: false; errors: string[] }

export class TemplateError extends Error {
  constructor(readonly errors: string[]) {
    super(`invalid deck template:\n${errors.map((e) => `- ${e}`).join('\n')}`)
    this.name = 'TemplateError'
  }
}

/** Validates a parsed template: shape, format version, unique deck names and card ids, and every card's checks. */
export function validateTemplate(input: unknown): TemplateValidation {
  const parsed = RawTemplateSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) }
  }
  const raw = parsed.data
  if (raw.format_version !== TEMPLATE_FORMAT_VERSION) {
    return { ok: false, errors: [`unsupported template format_version ${raw.format_version} (expected ${TEMPLATE_FORMAT_VERSION})`] }
  }

  const errors: string[] = []
  const deckNames = new Map<string, string>()
  const cardIds = new Set<string>()

  const walk = (d: RawDeck): TemplateDeck => {
    const key = d.name.trim().toLowerCase()
    if (deckNames.has(key)) errors.push(`duplicate deck name "${d.name}" (already used by "${deckNames.get(key)}")`)
    else deckNames.set(key, d.name)
    const cards: TemplateCard[] = []
    for (const c of d.cards ?? []) {
      if (cardIds.has(c.id)) errors.push(`duplicate card id "${c.id}"`)
      cardIds.add(c.id)
      const v = validateCheckSet(c.check_set, { generated: true })
      if (!v.ok) {
        errors.push(...v.errors.map((e) => `card "${c.id}": ${e}`))
        continue
      }
      cards.push({ id: c.id, question: c.question, answer: c.answer, check_set: v.value })
    }
    return { name: d.name, children: (d.children ?? []).map(walk), cards }
  }
  const deck = walk(raw.deck)

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: { format_version: TEMPLATE_FORMAT_VERSION, id: raw.id, name: raw.name, deck } }
}

/** Reads and validates a template file. Throws TemplateError listing every problem. */
export function loadTemplate(path: string): DeckTemplate {
  let json: unknown
  try {
    json = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    throw new TemplateError([`cannot read ${path}: ${(e as Error).message}`])
  }
  const v = validateTemplate(json)
  if (!v.ok) throw new TemplateError(v.errors)
  return v.value
}

/** Every card in the tree, depth-first, with its deck path. */
export function flattenCards(t: DeckTemplate): FlatTemplateCard[] {
  const out: FlatTemplateCard[] = []
  const walk = (d: TemplateDeck, path: string[]) => {
    const here = [...path, d.name]
    for (const c of d.cards) out.push({ ...c, deckPath: here })
    for (const child of d.children) walk(child, here)
  }
  walk(t.deck, [])
  return out
}

/** Path of the bundled Solar System starter template, relative to the repo / app root. */
export function solarSystemTemplatePath(root = resolve(__dirname, '../../..')): string {
  return resolve(root, 'resources/templates/solar-system.json')
}
