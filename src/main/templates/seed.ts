/**
 * Seeds bundled deck templates into the library once, at startup (deck-templates spec).
 * Cards come with their bundled checks, so seeding never calls the generator or the marker.
 */
import type { Repo } from '../db/repo'
import type { Scheduler } from '../domain/scheduler'
import { loadTemplate, type DeckTemplate, type TemplateDeck } from './template'

export const SEEDED_TEMPLATES_KEY = 'seeded_templates'
export const SOLAR_SYSTEM_TEMPLATE_ID = 'solar-system'

export type SeedRecord = { version: number; seeded_at: string; created: boolean }
export type SeededTemplates = Record<string, SeedRecord>

export type SeedOutcome =
  | { kind: 'already_seeded' }
  | { kind: 'created'; deckId: string; decks: number; cards: number }
  | { kind: 'skipped_existing'; deckId: string }

export const templatePromptVersion = (t: Pick<DeckTemplate, 'id' | 'format_version'>): string =>
  `template:${t.id}@${t.format_version}`

export class TemplateSeeder {
  constructor(
    private repo: Repo,
    private scheduler: Scheduler,
    private solarSystemFile: string,
    private now: () => Date = () => new Date()
  ) {}

  isSeeded(templateId: string): boolean {
    return !!this.repo.getSetting<SeededTemplates>(SEEDED_TEMPLATES_KEY)?.[templateId]
  }

  /** Seeds the bundled Solar System template unless already recorded. Throws if the file is unreadable or invalid. */
  seedSolarSystem(): SeedOutcome {
    if (this.isSeeded(SOLAR_SYSTEM_TEMPLATE_ID)) return { kind: 'already_seeded' }
    return this.seed(loadTemplate(this.solarSystemFile))
  }

  /** Creates the template's deck tree and cards and records the seeding, all in one transaction. */
  seed(t: DeckTemplate): SeedOutcome {
    const { repo } = this
    return repo.tx(() => {
      if (this.isSeeded(t.id)) return { kind: 'already_seeded' } as const
      const existing = repo.topLevelDeckNamed(t.deck.name)
      if (existing) {
        this.record(t, false)
        return { kind: 'skipped_existing', deckId: existing.id } as const
      }
      const promptVersion = templatePromptVersion(t)
      const at = this.now()
      let decks = 0
      let cards = 0
      const walk = (d: TemplateDeck, parentId: string | null): string => {
        const deck = repo.createDeck(d.name, parentId)
        decks++
        for (const c of d.cards) {
          const card = repo.createCard(deck.id, c.question, c.answer, { status: 'ready', manualMarking: false })
          const cs = repo.insertCheckSet({
            card_id: card.id,
            parent_id: null,
            author: 'generator',
            prompt_version: promptVersion,
            json: c.check_set
          })
          repo.setMarkability(cs.id, true)
          repo.setActiveCheckSet(card.id, cs.id)
          for (const ta of c.check_set.test_answers) repo.addBankEntry(card.id, ta.answer, ta.expected, 'seeded')
          this.scheduler.ensureScheduled(card.id, at)
          cards++
        }
        for (const child of d.children) walk(child, deck.id)
        return deck.id
      }
      const deckId = walk(t.deck, null)
      this.record(t, true)
      return { kind: 'created', deckId, decks, cards } as const
    })
  }

  private record(t: DeckTemplate, created: boolean): void {
    const all = this.repo.getSetting<SeededTemplates>(SEEDED_TEMPLATES_KEY) ?? {}
    all[t.id] = { version: t.format_version, seeded_at: this.now().toISOString(), created }
    this.repo.setSetting(SEEDED_TEMPLATES_KEY, all)
  }
}
