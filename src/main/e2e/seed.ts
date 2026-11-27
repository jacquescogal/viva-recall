/**
 * Seeds the e2e fixture (e2e/fixture.json) into a fresh database. Every date is relative to `now`, so the
 * same fixture gives the same picture on any day: review history in the past, due dates spread over the
 * coming months, and a few cards due right now for the study flow.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { CheckSetSchema, semanticErrors, type CheckSet } from '@shared/checkSet'
import { mediaRef } from '@shared/richText'
import { normaliseTags } from '@shared/tags'
import type { AppConfig, DeckState, Grade } from '@shared/types'
import type { ConfigStore } from '../config'
import { DEFAULT_CONFIG } from '../config'
import type { Repo } from '../db/repo'
import type { Scheduler, StoredFsrs } from '../domain/scheduler'
import type { MediaService } from '../services/media'
import type { TemplateSeeder } from '../templates/seed'

export const E2E_SEEDED_KEY = 'e2e_seeded'

const HOUR = 3_600_000
const DAY = 24 * HOUR

export interface FixtureReview {
  daysAgo: number
  grade: Grade
  /** Answer time recorded with the review. */
  seconds?: number
}

interface FixtureCardBase {
  question: string
  reviews?: FixtureReview[]
  /** When the card is due, relative to now; negative means overdue (due now). Default: one day ahead. */
  dueInHours?: number
  /** The card's tags (normalised as given). */
  tags?: string[]
  /** An image (a file next to the fixture) stored through the media service and referenced after the question. */
  image?: { file: string; alt: string }
}
export interface FixtureFreeCard extends FixtureCardBase {
  answer: string
  /** Key point check instructions, all required. */
  keyPoints: string[]
  misconceptions?: { instructions: string; whyWrong: string }[]
  /** Three test answers: the first two correct, the last wrong. */
  testAnswers: [string, string, string]
}
export interface FixtureMcqCard extends FixtureCardBase {
  options: string[]
  correct: number
}
export type FixtureCard = FixtureFreeCard | FixtureMcqCard

export interface FixtureDeck {
  name: string
  state?: DeckState
  cards?: FixtureCard[]
  children?: FixtureDeck[]
}

export interface E2eFixture {
  decks: FixtureDeck[]
  /** Spreads the bundled Solar System template's cards over the coming months. */
  template: { reviews: FixtureReview[]; firstDueInDays: number; spacingDays: number }
  /** Where image files are read from: the fixture file's folder (set by loadFixture). */
  baseDir?: string
}

export function loadFixture(file: string): E2eFixture {
  return { ...(JSON.parse(readFileSync(file, 'utf8')) as E2eFixture), baseDir: dirname(file) }
}

const crit = (yes: string, no: string) => ({ true: yes, false: no })

export function checkSetFor(c: FixtureFreeCard): CheckSet {
  const cs = CheckSetSchema.parse({
    key_points: c.keyPoints.map((instructions, i) => ({
      id: `kp${i + 1}`,
      instructions,
      criteria: crit('The answer states this point, in any wording.', 'The answer does not state this point.')
    })),
    misconceptions: (c.misconceptions ?? []).map((m, i) => ({
      id: `mc${i + 1}`,
      instructions: m.instructions,
      criteria: crit('The answer makes this claim.', 'The answer does not make this claim.'),
      why_wrong: m.whyWrong
    })),
    rule: { groups: c.keyPoints.map((_, i) => ({ any_of: [`kp${i + 1}`] })) },
    test_answers: [
      { answer: c.testAnswers[0], expected: 'correct', category: 'paraphrase' },
      { answer: c.testAnswers[1], expected: 'correct', category: 'paraphrase' },
      { answer: c.testAnswers[2], expected: 'wrong', category: c.misconceptions?.length ? 'misconception' : 'incomplete' }
    ]
  })
  const errors = semanticErrors(cs)
  if (errors.length) throw new Error(`e2e fixture card "${c.question}": ${errors.join('; ')}`)
  return cs
}

export interface SeedTarget {
  repo: Repo
  scheduler: Scheduler
  config: ConfigStore
  templates: TemplateSeeder
  media: Pick<MediaService, 'add'>
}

/** Replays the reviews in the past, then pins the due date. */
function schedule(t: SeedTarget, cardId: string, reviews: FixtureReview[], dueAt: Date, now: Date): void {
  const first = reviews.length ? Math.max(...reviews.map((r) => r.daysAgo)) : 0
  // Start from an empty state just before the first review (template cards were scheduled at seeding time).
  t.repo.deleteFsrsState(cardId)
  t.scheduler.ensureScheduled(cardId, new Date(now.getTime() - first * DAY - HOUR))
  for (const r of [...reviews].sort((a, b) => b.daysAgo - a.daysAgo)) {
    t.scheduler.apply(cardId, r.grade, 'auto', null, new Date(now.getTime() - r.daysAgo * DAY), (r.seconds ?? 20) * 1000)
  }
  const state = t.repo.getFsrsState(cardId)!.state as StoredFsrs
  const due = dueAt.toISOString()
  t.repo.setFsrsState(cardId, { ...state, due }, due)
}

function seedDeck(t: SeedTarget, d: FixtureDeck, parentId: string | null, now: Date, baseDir: string): void {
  const deck = t.repo.createDeck(d.name, parentId)
  if (d.state && d.state !== 'active') t.repo.setDeckState(deck.id, d.state)
  for (const c of d.cards ?? []) {
    let cardId: string
    const question = c.image ? `${c.question}\n\n${mediaRef(t.media.add(readFileSync(resolve(baseDir, c.image.file)), now), c.image.alt)}` : c.question
    if ('options' in c) {
      cardId = t.repo.createMcqCard(deck.id, question, { options: c.options, correct: c.correct }).id
    } else {
      const card = t.repo.createCard(deck.id, question, c.answer, { status: 'ready', manualMarking: false })
      const cs = checkSetFor(c)
      const row = t.repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', prompt_version: 'e2e-fixture', json: cs })
      t.repo.setMarkability(row.id, true)
      t.repo.setActiveCheckSet(card.id, row.id)
      for (const ta of cs.test_answers) t.repo.addBankEntry(card.id, ta.answer, ta.expected, 'seeded')
      cardId = card.id
    }
    schedule(t, cardId, c.reviews ?? [], new Date(now.getTime() + (c.dueInHours ?? 24) * HOUR), now)
    if (c.tags?.length) t.repo.replaceCardTags(cardId, normaliseTags(c.tags))
  }
  for (const child of d.children ?? []) seedDeck(t, child, deck.id, now, baseDir)
}

/** The app config for e2e: set up, Jev (stubbed), agents pointed at an unroutable stub address. */
export function e2eConfig(): AppConfig {
  const agent = { provider: 'openai_compat' as const, baseUrl: 'http://e2e-stub.invalid/v1/', model: 'e2e-stub' }
  return { ...DEFAULT_CONFIG, agents: { generator: agent, appeal: { ...agent } }, setupComplete: true }
}

/** Seeds once per database; a second launch on the same user-data directory keeps what the first wrote. */
export function seedE2eFixture(t: SeedTarget, fixture: E2eFixture, now = new Date()): boolean {
  if (t.repo.getSetting(E2E_SEEDED_KEY)) return false
  t.repo.tx(() => {
    t.config.save(e2eConfig())
    t.templates.seedSolarSystem()
    const templateCards = t.repo.listCards(undefined, { includeArchived: true })
    templateCards.forEach((c, i) => {
      const due = new Date(now.getTime() + (fixture.template.firstDueInDays + i * fixture.template.spacingDays) * DAY)
      schedule(t, c.id, fixture.template.reviews, due, now)
    })
    for (const d of fixture.decks) seedDeck(t, d, null, now, fixture.baseDir ?? '.')
    t.repo.setSetting(E2E_SEEDED_KEY, { at: now.toISOString() })
  })
  return true
}
