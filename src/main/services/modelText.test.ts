import { describe, expect, it } from 'vitest'
import { mediaRef } from '@shared/richText'
import type { CheckSet } from '@shared/checkSet'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import type { Marker, MarkerChecks, MarkerState } from '../marker/marker'
import { GENERATOR_PROMPT_VERSION } from '../prompts/generator'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { AppealService } from './appeals'
import { CardService } from './cards'
import { GenerationQueue, IMAGE_ANSWER_REASON } from './generation'
import { MarkingService } from './marking'
import { RepairService, reworkQuestionTurn } from './repair'
import { StudyService } from './study'

const H = 'a'.repeat(64)
const H2 = 'b'.repeat(64)
const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

/** A KeywordMarker that records every state it is sent. */
class RecordingMarker implements Marker {
  readonly kind = 'jev' as const
  states: MarkerState[] = []
  private inner = new KeywordMarker(rules)
  modelVersion = () => this.inner.modelVersion()
  noul(state: MarkerState, checks: MarkerChecks) {
    this.states.push(state)
    return this.inner.noul(state, checks)
  }
}

/** A generator that records each first user message and returns a valid check set. */
function recordingLlm(reply: () => string = () => JSON.stringify(sampleCheckSet())) {
  const messages: string[] = []
  const llm: LlmClient & { calls: number } = {
    calls: 0,
    async chat(m) {
      this.calls++
      messages.push(m[0].content)
      return reply()
    }
  }
  return { llm, messages }
}

async function drain(repo: ReturnType<typeof memoryRepo>, cardId: string) {
  for (let i = 0; i < 100; i++) {
    const s = repo.getCard(cardId)!.status
    if (s !== 'queued' && s !== 'generating') return s
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('queue did not drain')
}

function setup(question: string, answer: string, llmReplies: string[] = []) {
  const repo = memoryRepo()
  const marker = new RecordingMarker()
  const profile = repo.saveMarkerProfile('jev', 'fake-1', {
    mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
  })
  const marking = new MarkingService(repo, () => marker, async () => profile)
  const scheduler = new Scheduler(repo)
  const systems: string[] = []
  const { llm, messages } = recordingLlm(() => llmReplies.shift() ?? JSON.stringify(sampleCheckSet()))
  const chat = llm.chat.bind(llm)
  llm.chat = async (m, o) => {
    systems.push(o.system ?? '')
    return chat(m, o)
  }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 1, onChange: () => {} })
  const cards = new CardService(repo, queue, marking, scheduler)
  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, question, answer)
  return { repo, marker, marking, scheduler, queue, cards, llm, messages, systems, card }
}

function withChecks(t: ReturnType<typeof setup>, cs: CheckSet = sampleCheckSet()) {
  const row = t.repo.insertCheckSet({ card_id: t.card.id, parent_id: null, author: 'generator', json: cs })
  t.repo.setActiveCheckSet(t.card.id, row.id)
  t.repo.replaceSeededBank(t.card.id, cs.test_answers.map((a) => ({ answer: a.answer, expected: a.expected })))
  t.repo.setCardStatus(t.card.id, 'ready')
  t.scheduler.ensureScheduled(t.card.id)
}

describe('the marker sees images as descriptions', () => {
  it('sends the question with the diagram described, never the media hash', async () => {
    const t = setup(`Name the chamber marked A ${mediaRef(H, 'diagram')}`, 'The left ventricle')
    withChecks(t)
    await new StudyService(t.repo, t.marking, t.scheduler).submit(t.card.id, 'left ventricle')
    expect(t.marker.states).toHaveLength(1)
    expect(t.marker.states[0]).toEqual({ question: 'Name the chamber marked A [Image: diagram]', learner_answer: 'left ventricle' })
    expect(JSON.stringify(t.marker.states)).not.toContain(H)
  })

  it('describes an image in the learner’s typed answer too', async () => {
    const t = setup('Name the chamber marked A', 'The left ventricle')
    withChecks(t)
    await new StudyService(t.repo, t.marking, t.scheduler).submit(t.card.id, `left ventricle ${mediaRef(H, 'x')}`)
    expect(t.marker.states[0].learner_answer).toBe('left ventricle [Image: x]')
    expect(JSON.stringify(t.marker.states)).not.toContain(H)
  })

  it('describes images in the markability test and run checks too', async () => {
    const t = setup(`Which valve? ${mediaRef(H, 'valve')}`, 'Borrowing costs more so people buy less.')
    await t.marking.markability(t.card.question, sampleCheckSet())
    await t.marking.runChecks(t.card.question, sampleCheckSet(), 'loans cost more')
    expect(t.marker.states.length).toBeGreaterThan(1)
    for (const s of t.marker.states) expect(s.question).toBe('Which valve? [Image: valve]')
  })

  it('leaves maths in the question unchanged', async () => {
    const t = setup('Solve $x^2 = 4$', 'x is 2 or -2')
    await t.marking.runChecks(t.card.question, sampleCheckSet(), 'x = 2')
    expect(t.marker.states[0].question).toBe('Solve $x^2 = 4$')
  })
})

describe('generation with images', () => {
  it('self-marks a card whose answer is only an image, without calling the generator', async () => {
    const t = setup('Which valve is this?', mediaRef(H, 'mitral valve'))
    t.queue.enqueue(t.card.id)
    expect(await drain(t.repo, t.card.id)).toBe('ready')
    expect(t.llm.calls).toBe(0)
    const card = t.repo.getCard(t.card.id)!
    expect(card.manual_marking).toBe(true)
    expect(card.status_reason).toBe(IMAGE_ANSWER_REASON)
    expect(IMAGE_ANSWER_REASON).toBe('This answer is an image, so you mark it yourself')
    expect(t.repo.getFsrsState(t.card.id)).toBeTruthy()
    expect(t.repo.activeCheckSet(t.card.id)).toBeUndefined()
  })

  it('an answer edited to only an image drops its old checks, and unticking manual marking queues it again', async () => {
    const t = setup('Which valve is this?', 'The mitral valve')
    withChecks(t)
    t.cards.editText(t.card.id, t.card.question, mediaRef(H, 'mitral valve'), true)
    expect(await drain(t.repo, t.card.id)).toBe('ready')
    expect(t.repo.getCard(t.card.id)).toMatchObject({ manual_marking: true, status_reason: IMAGE_ANSWER_REASON })
    expect(t.repo.activeCheckSet(t.card.id)).toBeUndefined()
    await t.cards.setManual(t.card.id, false)
    expect(await drain(t.repo, t.card.id)).toBe('ready')
    expect(t.repo.getCard(t.card.id)).toMatchObject({ manual_marking: true, status_reason: IMAGE_ANSWER_REASON })
    expect(t.repo.activeCheckSet(t.card.id)).toBeUndefined()
    expect(t.llm.calls).toBe(0)
  })

  it('also self-marks an answer of several images with only formatting around them', async () => {
    const t = setup('Which valves?', `**${mediaRef(H, 'one')}**\n\n- ${mediaRef(H2)}`)
    t.queue.enqueue(t.card.id)
    await drain(t.repo, t.card.id)
    expect(t.llm.calls).toBe(0)
    expect(t.repo.getCard(t.card.id)!.manual_marking).toBe(true)
  })

  it('sends an answer with an image and text, the image described', async () => {
    const t = setup(`Which valve? ${mediaRef(H, 'heart')}`, `The mitral valve ${mediaRef(H2, 'mitral valve')}`)
    t.queue.enqueue(t.card.id)
    await drain(t.repo, t.card.id)
    expect(t.messages[0]).toBe('<question>\nWhich valve? [Image: heart]\n</question>\n<answer_key>\nThe mitral valve [Image: mitral valve]\n</answer_key>')
    expect(t.repo.getCard(t.card.id)!.manual_marking).toBe(false)
  })

  it('sends maths in the answer unchanged and records the new prompt version', async () => {
    const t = setup('What are the roots of $x^2 = 4$?', 'The roots are $x = \\pm 2$')
    t.queue.enqueue(t.card.id)
    await drain(t.repo, t.card.id)
    expect(t.messages[0]).toContain('<answer_key>\nThe roots are $x = \\pm 2$\n</answer_key>')
    expect(t.repo.activeCheckSet(t.card.id)!.prompt_version).toBe(GENERATOR_PROMPT_VERSION)
    expect(GENERATOR_PROMPT_VERSION).toBe('gen-2026-11-27.4')
  })

  it('describes images in a cloze card’s derived question and answer', async () => {
    const t = setup('unused', 'unused')
    const note = t.repo.createNote('cloze', { text: `The {{c1::${mediaRef(H2, 'organelle')}}} beside ${mediaRef(H, 'cell')} makes ATP`, extra: '' })
    const card = t.repo.createCard(t.repo.listDecks()[0].id, `The […] beside ${mediaRef(H, 'cell')} makes ATP`, `mitochondria ${mediaRef(H2, 'organelle')}`, {
      note: { id: note.id, ord: 1 }
    })
    t.queue.enqueue(card.id)
    await drain(t.repo, card.id)
    expect(t.messages[0]).toContain('<question>\nThe […] beside [Image: cell] makes ATP\n</question>\n<answer_key>\nmitochondria [Image: organelle]\n</answer_key>')
    expect(t.messages[0]).not.toContain(H)
  })
})

describe('agent rewrites keep the card’s images', () => {
  const options = (o: object[]) => 'Here.\n```options\n' + JSON.stringify({ options: o }) + '\n```'

  it('repair: a rewritten question gets its image reference back, and the assistant saw only the description', async () => {
    const q = `Name the chamber marked A ${mediaRef(H, 'diagram')}`
    const t = setup(q, 'The left ventricle', [
      options([{ label: 'Clearer', explanation: 'x', action: 'rewrite_question', new_question: 'Which heart chamber is marked A? [Image: diagram]' }])
    ])
    withChecks(t)
    t.repo.setCardStatus(t.card.id, 'needs_attention', 'Hard to mark')
    const repair = new RepairService(t.repo, () => t.llm, t.cards, t.queue, t.marking)
    const s = await repair.open(t.card.id)
    expect(s.options![0].new_question).toBe(`Which heart chamber is marked A? ${mediaRef(H, 'diagram')}`)
    expect(t.systems[0]).toContain('Name the chamber marked A [Image: diagram]')
    expect(t.systems[0]).not.toContain(H)
  })

  it('repair: an image from the answer never moves into a rewritten question', async () => {
    const t = setup('Which valve is this?', `The mitral valve ${mediaRef(H, 'graph')}`, [
      options([{ label: 'Clearer', explanation: 'x', action: 'rewrite_question', new_question: 'Which heart valve is shown? [Image: graph]' }])
    ])
    withChecks(t)
    t.repo.setCardStatus(t.card.id, 'needs_attention', 'Hard to mark')
    const s = await new RepairService(t.repo, () => t.llm, t.cards, t.queue, t.marking).open(t.card.id)
    expect(s.options![0].new_question).toBe('Which heart valve is shown? [Image: graph]')
  })

  it('repair: a cloze passage fix keeps the passage’s images, and the assistant saw only descriptions', async () => {
    const passage = `The organ in ${mediaRef(H, 'chest')} is the {{c1::heart}}`
    const t = setup('unused', 'unused', [
      options([{ label: 'Clearer', explanation: 'x', action: 'rewrite_question', new_passage: 'The organ shown in [Image: chest] that pumps blood is the {{c1::heart}}' }])
    ])
    const note = t.repo.createNote('cloze', { text: passage, extra: `Seen in ${mediaRef(H2, 'scan')}` })
    t.repo.setCardNote(t.card.id, note.id, 1)
    t.repo.updateCardText(t.card.id, `The organ in ${mediaRef(H, 'chest')} is the […]`, 'heart')
    withChecks(t)
    t.repo.setCardStatus(t.card.id, 'needs_attention', 'Hard to mark')
    const s = await new RepairService(t.repo, () => t.llm, t.cards, t.queue, t.marking).open(t.card.id)
    expect(s.options![0].new_passage).toBe(`The organ shown in ${mediaRef(H, 'chest')} that pumps blood is the {{c1::heart}}`)
    expect(t.systems[0]).toContain('<passage>The organ in [Image: chest] is the {{c1::heart}}</passage>')
    expect(t.systems[0]).toContain('<extra>Seen in [Image: scan]</extra>')
    expect(t.systems[0]).not.toContain(H)
    expect(t.systems[0]).not.toContain(H2)
  })

  it('question rework: a reworded draft question keeps its image', async () => {
    const { llm } = recordingLlm(() =>
      options([{ label: 'Name it', explanation: 'x', action: 'rewrite_question', new_question: 'Which planet is shown? [Image: planet]' }])
    )
    const turn = await reworkQuestionTurn(llm, { question: `What is this? ${mediaRef(H, 'planet')}`, answer: 'Mars', wrong: [], reason: 'Unclear' }, [])
    expect(turn.options![0].new_question).toBe(`Which planet is shown? ${mediaRef(H, 'planet')}`)
  })

  it('appeal: a new answer key keeps the image it reuses', async () => {
    const answer = `Borrowing costs more so people buy less. ${mediaRef(H, 'graph')}`
    const reply = 'Here.\n```proposal\n' + JSON.stringify({ fix_type: 'answer_key_wrong', final_verdict: 'correct', explanation: 'x', new_answer: 'Loans cost more, so people buy less. [Image: graph]' }) + '\n```'
    const t = setup('Why do rate hikes slow inflation?', answer, [reply])
    withChecks(t)
    const appeals = new AppealService(t.repo, () => t.llm, t.marking, t.cards, t.scheduler)
    const r = await new StudyService(t.repo, t.marking, t.scheduler).submit(t.card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error('not marked')
    const a = appeals.open(r.mark.id)
    const turn = await appeals.send(a.id, 'I said it')
    expect(turn.appeal.proposal!.new_answer).toBe(`Loans cost more, so people buy less. ${mediaRef(H, 'graph')}`)
    expect(t.systems.at(-1)).toContain('[Image: graph]')
    expect(t.systems.at(-1)).not.toContain(H)
  })
})
