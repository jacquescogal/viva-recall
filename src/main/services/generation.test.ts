import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CLOZE_CARD_NOTE, GENERATOR_PROMPT_VERSION } from '../prompts/generator'
import { generateCheckSet, GenerationQueue, SUPERSEDED_REASON } from './generation'
import { MarkingService } from './marking'

const scripted = (outputs: string[]): LlmClient & { calls: number } => ({
  calls: 0,
  async chat() {
    this.calls++
    return outputs.shift() ?? '{}'
  }
})

// kp1 = "cost more", kp2 = "buy less", mc1 = "spend more"
const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

function setup(llmOutputs: string[], markerRules = rules) {
  const repo = memoryRepo()
  const deck = repo.createDeck('econ')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
  const marker = new KeywordMarker(markerRules)
  const marking = new MarkingService(repo, () => marker, async () => undefined)
  const scheduler = new Scheduler(repo)
  const changes: (string | null)[] = []
  const q = new GenerationQueue({
    repo,
    scheduler,
    marking,
    llm: () => scripted(llmOutputs),
    concurrency: () => 2,
    onChange: (id) => changes.push(id)
  })
  return { repo, card, q, marker, changes }
}

async function drain(repo: ReturnType<typeof memoryRepo>, cardId: string) {
  for (let i = 0; i < 100; i++) {
    const s = repo.getCard(cardId)!.status
    if (s !== 'queued' && s !== 'generating') return s
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('queue did not drain')
}

describe('generateCheckSet', () => {
  it('repairs once with validation errors', async () => {
    const llm = scripted(['{"key_points": []}', JSON.stringify(sampleCheckSet())])
    const cs = await generateCheckSet(llm, 'q', 'a')
    expect(cs.key_points).toHaveLength(2)
    expect(llm.calls).toBe(2)
  })

  it('fails after two invalid outputs', async () => {
    await expect(generateCheckSet(scripted(['nope', '{"x":1}']), 'q', 'a')).rejects.toThrow(/invalid twice/)
  })
})

describe('cloze cards', () => {
  /** A queue whose generator records the first user message of every call. */
  function recording() {
    const repo = memoryRepo()
    const deck = repo.createDeck('bio')
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    const messages: string[] = []
    const llm: LlmClient = {
      async chat(m) {
        messages.push(m[0].content)
        return JSON.stringify(sampleCheckSet())
      }
    }
    const q = new GenerationQueue({ repo, scheduler: new Scheduler(repo), marking, llm: () => llm, concurrency: () => 2, onChange: () => {} })
    return { repo, deck, q, messages }
  }

  it('marks a cloze card’s question as a gap passage and stores the current prompt version', async () => {
    const { repo, deck, q, messages } = recording()
    const note = repo.createNote('cloze', { text: 'The {{c1::mitochondria}} makes ATP', extra: '' })
    const card = repo.createCard(deck.id, 'The […] makes ATP', 'mitochondria', { note: { id: note.id, ord: 1 } })
    q.enqueue(card.id)
    await drain(repo, card.id)
    expect(messages).toHaveLength(1)
    expect(messages[0].startsWith(CLOZE_CARD_NOTE)).toBe(true)
    expect(messages[0]).toContain('<question>\nThe […] makes ATP\n</question>\n<answer_key>\nmitochondria\n</answer_key>')
    expect(repo.activeCheckSet(card.id)!.prompt_version).toBe(GENERATOR_PROMPT_VERSION)
  })

  it('a cloze card whose checks have no warnings and pass becomes ready and scheduled', async () => {
    const { repo, deck, q } = recording()
    const note = repo.createNote('cloze', { text: 'The price of one apple at FairPrice is {{c1::$5}}', extra: '' })
    const card = repo.createCard(deck.id, 'The price of one apple at FairPrice is […]', '$5', { note: { id: note.id, ord: 1 } })
    q.enqueue(card.id)
    expect(await drain(repo, card.id)).toBe('ready')
    expect(repo.activeCheckSet(card.id)!.json.quality_warnings).toEqual([])
    expect(repo.getFsrsState(card.id)).toBeDefined()
  })

  it('leaves a standalone card’s message as the plain question and answer key', async () => {
    const { repo, deck, q, messages } = recording()
    const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more.')
    q.enqueue(card.id)
    await drain(repo, card.id)
    expect(messages[0]).toBe('<question>\nWhy do rate hikes slow inflation?\n</question>\n<answer_key>\nBorrowing costs more.\n</answer_key>')
    expect(repo.activeCheckSet(card.id)!.prompt_version).toBe(GENERATOR_PROMPT_VERSION)
  })
})

describe('GenerationQueue', () => {
  it('enqueueMany queues every card with one notification', () => {
    const { repo, card, q, changes } = setup([])
    q.stop() // keep jobs queued so they can be counted
    const ids = [card.id, ...Array.from({ length: 99 }, (_, i) => repo.createCard(card.deck_id, `Q${i}`, `A${i}`).id)]
    q.enqueueMany(ids)
    const jobs = repo.db.prepare("SELECT COUNT(*) AS n FROM generation_jobs WHERE status = 'queued'").get() as { n: number }
    expect(jobs.n).toBe(100)
    expect(changes).toEqual([null])
  })

  it('generates, seeds the bank, passes markability → ready and scheduled', async () => {
    const { repo, card, q } = setup([JSON.stringify(sampleCheckSet())])
    q.enqueue(card.id)
    expect(await drain(repo, card.id)).toBe('ready')
    expect(repo.listBank(card.id).filter((b) => b.source === 'seeded')).toHaveLength(3)
    expect(repo.activeCheckSet(card.id)!.markability_passed).toBe(true)
    expect(repo.getFsrsState(card.id)).toBeDefined()
  })

  it('paraphrase failing a check → needs_attention naming the check', async () => {
    // marker cannot recognise "buy less" → paraphrase fails kp2
    const { repo, card, q } = setup([JSON.stringify(sampleCheckSet())], { kp1: ['cost more'], kp2: ['never'], mc1: ['spend more'] })
    q.enqueue(card.id)
    expect(await drain(repo, card.id)).toBe('needs_attention')
    expect(repo.getCard(card.id)!.status_reason).toContain('A correct answer worded differently failed check kp2')
    expect(repo.getFsrsState(card.id)).toBeUndefined()
  })

  it('quality warnings → needs_attention even when tests pass', async () => {
    const cs = { ...sampleCheckSet(), quality_warnings: ['the question asks two things'] }
    const { repo, card, q } = setup([JSON.stringify(cs)])
    q.enqueue(card.id)
    expect(await drain(repo, card.id)).toBe('needs_attention')
    expect(repo.getCard(card.id)!.status_reason).toContain('asks two things')
  })

  it('accuracy warning → needs_attention "Your answer may be wrong", checks unchanged', async () => {
    const cs = { ...sampleCheckSet(), accuracy_warnings: ['Since 2006 Pluto has been classified as a dwarf planet.'] }
    const { repo, card, q } = setup([JSON.stringify(cs)])
    q.enqueue(card.id)
    expect(await drain(repo, card.id)).toBe('needs_attention')
    expect(repo.getCard(card.id)!.status_reason).toBe('Your answer may be wrong: Since 2006 Pluto has been classified as a dwarf planet.')
    expect(repo.activeCheckSet(card.id)!.json.key_points).toHaveLength(2)
  })

  it('invalid output twice → failed with the error', async () => {
    const { repo, card, q } = setup(['x', 'y'])
    q.enqueue(card.id)
    expect(await drain(repo, card.id)).toBe('failed')
  })

  it('regenerate creates a new version with the previous as parent', async () => {
    const { repo, card, q } = setup([JSON.stringify(sampleCheckSet()), JSON.stringify(sampleCheckSet())])
    q.enqueue(card.id)
    await drain(repo, card.id)
    const v1 = repo.activeCheckSet(card.id)!
    q.enqueue(card.id)
    await drain(repo, card.id)
    const v2 = repo.activeCheckSet(card.id)!
    expect(v2.version).toBe(2)
    expect(v2.parent_id).toBe(v1.id)
  })

  it('a job whose card was re-fixed while it generated leaves the card alone and is superseded', async () => {
    const repo = memoryRepo()
    const card = repo.createCard(repo.createDeck('econ').id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
    const marking = new MarkingService(repo, () => new KeywordMarker(rules), async () => undefined)
    let answer!: (raw: string) => void
    const llm: LlmClient = { chat: () => new Promise<string>((r) => (answer = r)) }
    const q = new GenerationQueue({ repo, scheduler: new Scheduler(repo), marking, llm: () => llm, concurrency: () => 1, onChange: () => {} })
    repo.setFixing(card.id, 'regenerating')
    q.enqueue(card.id)
    await new Promise((r) => setTimeout(r, 5))
    repo.db.prepare("UPDATE cards SET fixing_since = '2099-01-01T00:00:00.000Z' WHERE id = ?").run(card.id) // the fix was re-applied
    answer(JSON.stringify(sampleCheckSet()))
    await new Promise((r) => setTimeout(r, 5))
    expect(repo.getCard(card.id)).toMatchObject({ status: 'generating', fixing: 'regenerating', active_check_set_id: null })
    expect(repo.listCheckSets(card.id)).toEqual([])
    expect(repo.db.prepare('SELECT status, error FROM generation_jobs').get()).toEqual({ status: 'failed', error: SUPERSEDED_REASON })
  })

  it('interrupted jobs resume on start', async () => {
    const { repo, card, q } = setup([JSON.stringify(sampleCheckSet())])
    repo.enqueueJob(card.id)
    repo.db.prepare("UPDATE generation_jobs SET status = 'generating'").run()
    repo.setCardStatus(card.id, 'generating')
    q.start()
    expect(await drain(repo, card.id)).toBe('ready')
  })
})
