import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { StudyService } from './study'

function setup() {
  const repo = memoryRepo()
  const scheduler = new Scheduler(repo)
  const marker = new KeywordMarker({ kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] })
  const marking = new MarkingService(repo, () => marker, async () => undefined)
  const client: LlmClient = { chat: async () => JSON.stringify(sampleCheckSet()) }
  const changes: (string | null)[] = []
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => client, concurrency: () => 2, onChange: (id) => changes.push(id) })
  queue.stop() // keep any job queued so it can be counted
  const cards = new CardService(repo, queue, marking, scheduler, (id) => changes.push(id))
  const deck = repo.createDeck('Space')
  return { repo, scheduler, marking, cards, deck, changes }
}

const planets = (correct: string[] = ['Jupiter'], texts = ['Mars', 'Venus', 'Jupiter']) => texts.map((text) => ({ text, correct: correct.includes(text) }))
const jobs = (repo: ReturnType<typeof memoryRepo>) => (repo.db.prepare('SELECT COUNT(*) AS n FROM generation_jobs').get() as { n: number }).n
const cardCount = (repo: ReturnType<typeof memoryRepo>) => (repo.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n

describe('creating a multiple-choice card', () => {
  it('is mcq, ready, due now and never queued for generation', () => {
    const { repo, cards, deck, changes } = setup()
    const before = Date.now()
    const card = cards.createMcq(deck.id, 'Which planet is largest?', planets())
    expect(card).toMatchObject({ kind: 'mcq', status: 'ready', answer: 'Jupiter', mcq: { options: ['Mars', 'Venus', 'Jupiter'], correct: 2 } })
    const fsrs = repo.getFsrsState(card.id)!
    expect(Date.parse(fsrs.due_at)).toBeGreaterThanOrEqual(before - 1)
    expect(Date.parse(fsrs.due_at)).toBeLessThanOrEqual(Date.now())
    expect(jobs(repo)).toBe(0)
    expect(changes).toEqual([card.id])
  })

  it.each([
    ['one option', planets(['Mars'], ['Mars']), /at least 2 options/],
    ['two correct options', planets(['Mars', 'Jupiter']), /exactly one option as correct/],
    ['duplicate options', planets(['Jupiter'], ['Mars', ' mars', 'Jupiter']), /“mars” is listed more than once/]
  ])('fails readably and saves nothing with %s', (_name, options, message) => {
    const { repo, cards, deck } = setup()
    expect(() => cards.createMcq(deck.id, 'Which planet is largest?', options)).toThrow(message)
    expect(cardCount(repo)).toBe(0)
    expect(jobs(repo)).toBe(0)
  })

  it('fails for an unknown deck and saves nothing', () => {
    const { repo, cards } = setup()
    expect(() => cards.createMcq('nope', 'Which planet is largest?', planets())).toThrow(/deck not found/)
    expect(cardCount(repo)).toBe(0)
  })

  it('free-text cards are still kind free and queued', () => {
    const { repo, cards, deck } = setup()
    const card = cards.create(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more.')
    expect(card).toMatchObject({ kind: 'free', mcq: null, status: 'queued' })
    expect(jobs(repo)).toBe(1)
  })
})

describe('editing a multiple-choice card', () => {
  it('saves the new options and keeps the schedule and history', () => {
    const { repo, scheduler, cards, deck } = setup()
    const card = cards.createMcq(deck.id, 'Which planet is largest?', planets())
    scheduler.apply(card.id, 3, 'manual', null)
    const before = repo.getFsrsState(card.id)!
    const edited = cards.editMcq(card.id, 'Which planet is smallest?', planets(['Mercury'], ['Mercury', 'Mars', 'Jupiter', 'Saturn']))
    expect(edited).toMatchObject({
      question: 'Which planet is smallest?',
      answer: 'Mercury',
      mcq: { options: ['Mercury', 'Mars', 'Jupiter', 'Saturn'], correct: 0 }
    })
    expect(repo.getFsrsState(card.id)).toEqual(before)
    expect(repo.listReviewLog(card.id)).toHaveLength(1)
    expect(jobs(repo)).toBe(0)
  })

  it('an invalid edit leaves the card unchanged', () => {
    const { repo, cards, deck } = setup()
    const card = cards.createMcq(deck.id, 'Which planet is largest?', planets())
    expect(() => cards.editMcq(card.id, 'Changed?', planets(['Jupiter'], ['Mars', 'MARS', 'Jupiter']))).toThrow(/listed more than once/)
    expect(repo.getCard(card.id)).toMatchObject({ question: 'Which planet is largest?', mcq: card.mcq })
  })

  it('refuses free-text cards', () => {
    const { repo, cards, deck } = setup()
    const card = cards.create(deck.id, 'q', 'a')
    expect(() => cards.editMcq(card.id, 'q', planets())).toThrow(/not multiple choice/)
    expect(repo.getCard(card.id)).toMatchObject({ kind: 'free', question: 'q', answer: 'a', mcq: null })
  })

  it('refuses regenerate and written-answer edits without queueing', () => {
    const { repo, cards, deck } = setup()
    const card = cards.createMcq(deck.id, 'Which planet is largest?', planets())
    expect(() => cards.regenerate(card.id)).toThrow(/no generated checks/)
    expect(() => cards.editText(card.id, 'q', 'a', true)).toThrow(/no generated checks/)
    expect(jobs(repo)).toBe(0)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', answer: 'Jupiter' })
  })
})

describe('manual marking toggle on a multiple-choice card', () => {
  it('turning manual marking off or on never queues generation and keeps it ready', async () => {
    const { repo, cards, deck } = setup()
    const card = cards.createMcq(deck.id, 'Which planet is largest?', planets())
    await cards.setManual(card.id, true)
    await cards.setManual(card.id, false)
    expect(jobs(repo)).toBe(0)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', kind: 'mcq' })
  })
})

describe('multiple-choice cards in the study queue', () => {
  it('includes due multiple-choice cards in due and study-ahead, and due counts agree', () => {
    const { repo, scheduler, marking, cards, deck } = setup()
    const mcq = cards.createMcq(deck.id, 'Which planet is largest?', planets())
    const free = repo.createCard(deck.id, 'q', 'a', { status: 'ready', manualMarking: true })
    scheduler.ensureScheduled(free.id)
    const study = new StudyService(repo, marking, scheduler)
    const due = study.due([deck.id]).map((i) => i.card.id)
    expect(due.sort()).toEqual([mcq.id, free.id].sort())
    expect(study.due([deck.id], '2999-12-31', 0).map((i) => i.card.id).sort()).toEqual([mcq.id, free.id].sort())
    // Deck due counts and the schedules behind the lobby count, forecast and maturity present the same cards.
    const at = new Date().toISOString()
    expect(repo.deckStats(at)[deck.id].due).toBe(2)
    expect(repo.readySchedules([deck.id]).filter((s) => s.due_at <= at).map((s) => s.card_id).sort()).toEqual(due.sort())
  })
})
