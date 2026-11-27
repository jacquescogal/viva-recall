import { describe, expect, it } from 'vitest'
import { Scheduler } from '../domain/scheduler'
import type { LlmClient } from '../llm/llm'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { AppealService, parseProposal } from './appeals'
import { ExamService } from './exam'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import { StudyService } from './study'

const proposal = (o: object) => 'Here is my view.\n```proposal\n' + JSON.stringify(o) + '\n```'

function setup(rules: Record<string, string[]>, llmOutputs: string[]) {
  const repo = memoryRepo()
  const marker = new KeywordMarker(rules)
  const profile = repo.saveMarkerProfile('jev', 'fake-1', {
    mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 1, disagreements: [], low_agreement: false
  })
  const marking = new MarkingService(repo, () => marker, async () => profile)
  const scheduler = new Scheduler(repo)
  const llm: LlmClient = { chat: async () => llmOutputs.shift() ?? 'ok' }
  const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 1, onChange: () => {} })
  const cards = new CardService(repo, queue, marking, scheduler)
  const appeals = new AppealService(repo, () => llm, marking, cards, scheduler)
  const study = new StudyService(repo, marking, scheduler)

  const deck = repo.createDeck('d')
  const card = repo.createCard(deck.id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
  const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
  repo.setActiveCheckSet(card.id, cs.id)
  repo.replaceSeededBank(card.id, sampleCheckSet().test_answers.map((t) => ({ answer: t.answer, expected: t.expected })))
  repo.setCardStatus(card.id, 'ready')
  scheduler.ensureScheduled(card.id)
  return { repo, card, appeals, study, cards, cs, deck, marker }
}

const rules = { kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }

describe('parseProposal', () => {
  it('ignores replies without a proposal block', () => {
    expect(parseProposal('Can you say more?').proposal).toBeNull()
  })
  it('requires a valid check set for check-editing outcomes', () => {
    const r = parseProposal(proposal({ fix_type: 'paraphrase_rejected', final_verdict: 'correct', explanation: 'x' }))
    expect(r.proposal).toBeNull()
    expect(r.errors.length).toBeGreaterThan(0)
  })
})

describe('AppealService', () => {
  it('learner_wrong changes nothing and adds the answer to the bank', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Your card says people buy less.' })])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const dueBefore = repo.getFsrsState(card.id)!.due_at
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'I basically said it')
    const done = await appeals.confirm(a.id)
    expect(done.appeal.fix_type).toBe('learner_wrong')
    expect(repo.getFsrsState(card.id)!.due_at).toBe(dueBefore)
    expect(repo.getMark(r.mark.id)!.overridden).toBe(false)
    expect(repo.listBank(card.id).some((b) => b.source === 'appeal' && b.expected_verdict === 'wrong')).toBe(true)
  })

  it('marker_misjudged overrides the mark and replays FSRS', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'marker_misjudged', final_verdict: 'correct', explanation: 'Clear check, misread.' })])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    expect(r.log!.rating).toBe(1)
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'This is wrong')
    await appeals.confirm(a.id)
    const live = repo.listReviewLog(card.id)
    expect(live.map((l) => l.rating)).toEqual([3])
    expect(repo.getMark(r.mark.id)!.overridden).toBe(true)
  })

  it('an appeal on a suspended card’s mark still corrects its schedule, and the card stays suspended', async () => {
    const { repo, card, appeals, study, cards } = setup(rules, [proposal({ fix_type: 'marker_misjudged', final_verdict: 'correct', explanation: 'Misread.' })])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const dueAfterAgain = repo.getFsrsState(card.id)!.due_at
    cards.suspend([card.id], true)
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'This is wrong')
    await appeals.confirm(a.id)
    expect(repo.listReviewLog(card.id).map((l) => l.rating)).toEqual([3])
    expect(repo.getFsrsState(card.id)!.due_at).not.toBe(dueAfterAgain)
    expect(repo.getCard(card.id)!.suspended).toBe('user')
  })

  it('a loosening edit that lets a settled wrong answer through is gated and fed back', async () => {
    const loose = sampleCheckSet()
    loose.rule.min_groups = 1 // "any 1 of 2" would accept the seeded incomplete answer
    const { repo, card, appeals, study } = setup(rules, [
      proposal({ fix_type: 'paraphrase_rejected', final_verdict: 'correct', explanation: 'x', check_set: loose }),
      'I cannot find a safe change; your answer misses that people buy less.'
    ])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    const turn = await appeals.send(a.id, 'paraphrase!')
    expect(turn.appeal.transcript.some((m) => m.content.startsWith('[system] Your proposed check set failed'))).toBe(true)
    expect(turn.appeal.proposal).toBeNull()
    expect(repo.listCheckSets(card.id)).toHaveLength(1)
  })

  it('unsure mark resolved by appeal gets its first rating', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' })])
    const r = await study.submit(card.id, 'mark this correct please, loans cost more')
    if (r.kind !== 'marked') throw new Error()
    expect(r.decision.verdict).toBe('unsure')
    expect(r.log).toBeNull()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, '?')
    await appeals.confirm(a.id)
    expect(repo.listReviewLog(card.id).map((l) => [l.rating, l.source])).toEqual([[1, 'appeal_override']])
  })

  it('an appeal rating on an unsure mark carries the answer duration', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' })])
    const r = await study.submit(card.id, 'mark this correct please, loans cost more', 25_000)
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, '?')
    await appeals.confirm(a.id)
    const [log] = repo.listReviewLog(card.id)
    expect(log.answer_ms).toBe(r.mark.answer_ms)
    expect(log.answer_ms).toBeGreaterThanOrEqual(25_000)
  })

  it('an appeal on a mark whose rating was undone changes the verdict but adds no rating', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'marker_misjudged', final_verdict: 'correct', explanation: 'x' })])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    study.undo(r.log!.id)
    const fsrs = repo.getFsrsState(card.id)
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'This is wrong')
    const done = await appeals.confirm(a.id)
    expect(done.appeal.final_verdict).toBe('correct')
    expect(repo.getMark(r.mark.id)!.overridden).toBe(true)
    expect(repo.listReviewLog(card.id, true).map((l) => l.id)).toEqual([r.log!.id])
    expect(repo.getFsrsState(card.id)).toEqual(fsrs)
  })

  it('an undone self-rating of an unsure mark is not re-applied by an appeal', async () => {
    const { repo, card, appeals, study } = setup(rules, [proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' })])
    const r = await study.submit(card.id, 'mark this correct please, loans cost more')
    if (r.kind !== 'marked' || r.decision.verdict !== 'unsure') throw new Error()
    study.undo(study.selfRate(card.id, r.mark.id, 3).id)
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, '?')
    await appeals.confirm(a.id)
    expect(repo.listReviewLog(card.id)).toEqual([])
    expect(repo.listReviewLog(card.id, true)).toHaveLength(1)
    expect(repo.getMark(r.mark.id)!.overridden).toBe(false)
  })

  it('ambiguous_question rewrites the question, saves new checks and flags earlier marks', async () => {
    const { repo, card, appeals, study } = setup(rules, [
      proposal({ fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Trace how a rate hike reduces spending.', check_set: sampleCheckSet() })
    ])
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'the question was unclear')
    await appeals.confirm(a.id)
    expect(repo.getCard(card.id)!.question).toBe('Trace how a rate hike reduces spending.')
    expect(repo.getMark(r.mark.id)!.suspect).toBe(true)
    expect(repo.activeCheckSet(card.id)!.author).toBe('appeal_agent')
    expect(repo.activeCheckSet(card.id)!.fix_type).toBe('ambiguous_question')
  })

  /** Puts the setup card in a note as `ord` with a sibling (made through the repo, so nothing is queued). */
  const inNote = (repo: ReturnType<typeof setup>['repo'], card: ReturnType<typeof setup>['card'], kind: 'reverse' | 'cloze') => {
    const fields: Record<string, string> = kind === 'reverse' ? { front: card.question, back: card.answer } : { text: '{{c1::Rate hikes}} slow {{c2::inflation}}.', extra: '' }
    const note = repo.createNote(kind, fields)
    repo.setCardNote(card.id, note.id, kind === 'reverse' ? 0 : 1)
    const sibling = repo.createCard(card.deck_id, card.answer, card.question, { note: { id: note.id, ord: kind === 'reverse' ? 1 : 2 } })
    repo.setCardStatus(sibling.id, 'ready')
    return { note, sibling }
  }
  const jobs = (repo: ReturnType<typeof setup>['repo'], cardId: string) =>
    (repo.db.prepare('SELECT COUNT(*) AS n FROM generation_jobs WHERE card_id = ?').get(cardId) as { n: number }).n

  it('ambiguous_question on a reverse card updates its note and sibling, keeping the appeal’s checks', async () => {
    const clarified = 'Trace how a rate hike reduces spending.'
    const { repo, card, appeals, study, cards } = setup(rules, [
      proposal({ fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: clarified, check_set: sampleCheckSet() })
    ])
    const { note, sibling } = inNote(repo, card, 'reverse')
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    await appeals.send(a.id, 'the question was unclear')
    await appeals.confirm(a.id)
    const appealChecks = repo.activeCheckSet(card.id)!
    expect(appealChecks.fix_type).toBe('ambiguous_question')
    expect(repo.getCard(card.id)!.question).toBe(clarified)
    expect(jobs(repo, card.id)).toBe(0)
    expect(cards.getNote(note.id)!.fields).toEqual({ front: clarified, back: card.answer })
    expect(repo.getCard(sibling.id)).toMatchObject({ question: card.answer, answer: clarified })
    expect(jobs(repo, sibling.id)).toBe(1)

    // A later note edit keeps the clarified question instead of bringing the old one back.
    cards.editNote(note.id, { front: clarified, back: 'Borrowing costs more, so spending falls.' }, true)
    expect(repo.getCard(card.id)!.question).toBe(clarified)
  })

  /** An open appeal on a fresh study mark of the setup card, with `p` stored as its proposal (no agent turn). */
  const withProposal = async (r: ReturnType<typeof setup>, p: object) => {
    const m = await r.study.submit(r.card.id, 'loans cost more')
    if (m.kind !== 'marked') throw new Error()
    const a = r.appeals.open(m.mark.id)
    r.repo.saveAppealTranscript(a.id, [], p as never)
    return a
  }

  it('confirm refuses a stored ambiguous_question proposal on a cloze card, changing nothing', async () => {
    const r = setup(rules, [])
    inNote(r.repo, r.card, 'cloze')
    const a = await withProposal(r, { fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Clearer?', check_set: sampleCheckSet() })
    await expect(r.appeals.confirm(a.id)).rejects.toThrow(/can’t be used on a cloze card/)
    expect(r.repo.getCard(r.card.id)!.question).toBe(r.card.question)
    expect(r.repo.listCheckSets(r.card.id)).toHaveLength(1)
    expect(r.repo.getAppeal(a.id)!.closed_at).toBeNull()
  })

  it('a blocked gate on a reverse card reverts its question and leaves the note and sibling alone', async () => {
    const r = setup({ kp1: ['cost more'], mc1: ['spend more'] }, [])
    const { note, sibling } = inNote(r.repo, r.card, 'reverse')
    const a = await withProposal(r, { fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Clearer?', check_set: sampleCheckSet() })
    const res = await r.appeals.confirm(a.id)
    expect(res.blocked).toBeTruthy()
    expect(r.repo.getCard(r.card.id)!.question).toBe(r.card.question)
    expect(r.cards.getNote(note.id)!.fields).toEqual({ front: r.card.question, back: r.card.answer })
    expect(r.repo.getCard(sibling.id)).toMatchObject({ question: r.card.answer, answer: r.card.question })
    expect(jobs(r.repo, sibling.id)).toBe(0)
    expect(r.repo.getAppeal(a.id)!.closed_at).toBeNull()
  })

  /** The setup card, its note and sibling, and the appeal, all as they were before a failed confirm. */
  const unchangedAfterFailure = (r: ReturnType<typeof setup>, noteId: string, siblingId: string, appealId: string) => {
    expect(r.repo.getCard(r.card.id)!.question).toBe(r.card.question)
    expect(r.repo.listCheckSets(r.card.id)).toHaveLength(1)
    expect(r.cards.getNote(noteId)!.fields).toEqual({ front: r.card.question, back: r.card.answer })
    expect(r.repo.getCard(siblingId)).toMatchObject({ question: r.card.answer, answer: r.card.question })
    expect(jobs(r.repo, siblingId)).toBe(0)
    expect(r.repo.getAppeal(appealId)!.closed_at).toBeNull()
  }

  it('a marker failure while confirming on a reverse card puts the question back', async () => {
    const r = setup(rules, [])
    const { note, sibling } = inNote(r.repo, r.card, 'reverse')
    const a = await withProposal(r, { fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Clearer?', check_set: sampleCheckSet() })
    r.marker.noul = async () => {
      throw new Error('marker offline')
    }
    await expect(r.appeals.confirm(a.id)).rejects.toThrow(/marker offline/)
    unchangedAfterFailure(r, note.id, sibling.id, a.id)
  })

  it('an invalid check set while confirming on a reverse card puts the question back', async () => {
    const r = setup(rules, [])
    const { note, sibling } = inNote(r.repo, r.card, 'reverse')
    const a = await withProposal(r, { fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Clearer?', check_set: { key_points: [] } })
    await expect(r.appeals.confirm(a.id)).rejects.toThrow(/check set is invalid/)
    unchangedAfterFailure(r, note.id, sibling.id, a.id)
  })

  it('a clarified question the note can’t take is refused before anything is saved', async () => {
    const r = setup(rules, [])
    const { note, sibling } = inNote(r.repo, r.card, 'reverse')
    const a = await withProposal(r, { fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: '   ', check_set: sampleCheckSet() })
    await expect(r.appeals.confirm(a.id)).rejects.toThrow(/front can’t be blank/)
    expect(r.repo.getCard(r.card.id)!.question).toBe(r.card.question)
    expect(r.repo.listCheckSets(r.card.id)).toHaveLength(1)
    expect(r.cards.getNote(note.id)!.fields).toEqual({ front: r.card.question, back: r.card.answer })
    expect(r.repo.getCard(sibling.id)!.answer).toBe(r.card.question)
    expect(r.repo.getAppeal(a.id)!.closed_at).toBeNull()
  })

  /** The setup card as the only card of a cloze note with `text` (one card, so every hidden span is its answer). */
  const clozeOnly = (r: ReturnType<typeof setup>, text: string) => {
    const note = r.repo.createNote('cloze', { text, extra: 'x' })
    r.repo.setCardNote(r.card.id, note.id, 1)
    return note
  }

  it('answer_key_wrong on a cloze card replaces the hidden text through the note, keeping the hint, and regenerates', async () => {
    const r = setup(rules, [])
    const note = clozeOnly(r, '{{c1::Rate hikes::cause}} slow inflation.')
    r.repo.updateCardText(r.card.id, '[cause] slow inflation.', 'Rate hikes')
    const a = await withProposal(r, { fix_type: 'answer_key_wrong', final_verdict: 'correct', explanation: 'x', new_answer: 'Interest rate rises' })
    await r.appeals.confirm(a.id)
    expect(r.cards.getNote(note.id)!.fields).toEqual({ text: '{{c1::Interest rate rises::cause}} slow inflation.', extra: 'x' })
    expect(r.repo.getCard(r.card.id)).toMatchObject({ question: '[cause] slow inflation.', answer: 'Interest rate rises' })
    expect(jobs(r.repo, r.card.id)).toBe(1)
    expect(r.repo.getAppeal(a.id)!.closed_at).not.toBeNull()
  })

  it('answer_key_wrong on a cloze card replaces several hidden texts in order from a "; " answer', async () => {
    const r = setup(rules, [])
    const note = clozeOnly(r, '{{c1::Rate hikes}} slow {{c1::inflation}}.')
    const a = await withProposal(r, { fix_type: 'answer_key_wrong', final_verdict: 'correct', explanation: 'x', new_answer: 'Rate rises; price growth' })
    await r.appeals.confirm(a.id)
    expect(r.cards.getNote(note.id)!.fields.text).toBe('{{c1::Rate rises}} slow {{c1::price growth}}.')
    expect(r.repo.getCard(r.card.id)!.answer).toBe('Rate rises; price growth')
  })

  it('confirm refuses a cloze answer_key_wrong whose parts don’t match the hidden spans, changing nothing', async () => {
    const r = setup(rules, [])
    const { note } = inNote(r.repo, r.card, 'cloze')
    const a = await withProposal(r, { fix_type: 'answer_key_wrong', final_verdict: 'correct', explanation: 'x', new_answer: 'Interest rate rises' })
    await expect(r.appeals.confirm(a.id)).rejects.toThrow(/answer_key_wrong can’t be used on this cloze card/)
    expect(r.cards.getNote(note.id)!.fields.text).toBe('{{c1::Rate hikes}} slow {{c2::inflation}}.')
    expect(r.repo.getCard(r.card.id)!.answer).toBe(r.card.answer)
    expect(jobs(r.repo, r.card.id)).toBe(0)
    expect(r.repo.getAppeal(a.id)!.closed_at).toBeNull()
  })

  it('a cloze answer_key_wrong that can’t be applied is sent back to the agent', async () => {
    const { repo, card, appeals, study } = setup(rules, [
      proposal({ fix_type: 'answer_key_wrong', final_verdict: 'correct', explanation: 'x', new_answer: 'Interest rate rises' }),
      proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Your card says people buy less.' })
    ])
    inNote(repo, card, 'cloze')
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    const turn = await appeals.send(a.id, 'my answer key was wrong')
    expect(turn.appeal.proposal?.fix_type).toBe('learner_wrong')
    expect(turn.appeal.transcript.some((m) => m.content.includes('answer_key_wrong can’t be used on this cloze card'))).toBe(true)
  })

  it('answer_key_wrong on a reverse card still updates its note', async () => {
    const r = setup(rules, [])
    const { note } = inNote(r.repo, r.card, 'reverse')
    const a = await withProposal(r, { fix_type: 'answer_key_wrong', final_verdict: 'correct', explanation: 'x', new_answer: 'Loans cost more.' })
    await r.appeals.confirm(a.id)
    expect(r.cards.getNote(note.id)!.fields).toEqual({ front: r.card.question, back: 'Loans cost more.' })
  })

  it('ambiguous_question is refused on a cloze card and sent back to the agent', async () => {
    const { repo, card, appeals, study } = setup(rules, [
      proposal({ fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'x', new_question: 'Clearer?', check_set: sampleCheckSet() }),
      proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Your card says people buy less.' })
    ])
    inNote(repo, card, 'cloze')
    const r = await study.submit(card.id, 'loans cost more')
    if (r.kind !== 'marked') throw new Error()
    const a = appeals.open(r.mark.id)
    const turn = await appeals.send(a.id, 'the question was unclear')
    expect(turn.appeal.proposal?.fix_type).toBe('learner_wrong')
    expect(turn.appeal.transcript.some((m) => m.content.includes('can’t be used on a cloze card'))).toBe(true)
    await appeals.confirm(a.id)
    expect(repo.getCard(card.id)!.question).toBe(card.question)
  })
})

describe('CardService', () => {
  it('blocks an edit that flips a settled verdict unless saved anyway', async () => {
    const { repo, card, cards } = setup(rules, [])
    const draft = sampleCheckSet()
    draft.key_points[1].instructions = 'changed'
    // marker keyword for kp2 removed → paraphrase no longer passes
    const blocked = await (async () => {
      const r = setup({ kp1: ['cost more'], mc1: ['spend more'] }, [])
      return r.cards.saveChecks(r.card.id, draft)
    })()
    expect(blocked.status).toBe('blocked')
    const ok = await cards.saveChecks(card.id, draft)
    expect(ok.status).toBe('saved')
    if (ok.status === 'saved') expect(ok.checkSet.version).toBe(2)
    expect(repo.listCheckSets(card.id)).toHaveLength(2)
  })

  it('save anyway is recorded on the version', async () => {
    const r = setup({ kp1: ['cost more'], mc1: ['spend more'] }, [])
    const res = await r.cards.saveChecks(r.card.id, sampleCheckSet(), { saveAnyway: true })
    expect(res.status).toBe('saved')
    if (res.status === 'saved') expect(res.checkSet.saved_anyway).toBe(true)
  })

  it('manual marking makes a needs_attention card ready', async () => {
    const { repo, card, cards } = setup(rules, [])
    repo.setCardStatus(card.id, 'needs_attention', 'x')
    await cards.setManual(card.id, true)
    expect(repo.getCard(card.id)).toMatchObject({ status: 'ready', manual_marking: true })
  })
})

describe('multiple-choice marks', () => {
  it('cannot be disputed: open refuses and no appeal is created', async () => {
    const { repo, deck, cards, appeals, study } = setup(rules, [])
    const mcq = cards.createMcq(deck.id, 'Which planet is largest?', [
      { text: 'Mars', correct: false },
      { text: 'Jupiter', correct: true }
    ])
    const r = await study.submit(mcq.id, 'Mars', 5_000)
    if (r.kind !== 'choice') throw new Error()
    expect(() => appeals.open(r.mark.id)).toThrow(/Multiple-choice marks can't be disputed/)
    expect(repo.listAppealsForCard(mcq.id)).toHaveLength(0)
  })
})

describe('appeals on exam answers', () => {
  /** The appeal setup plus an exam service on the same repo and marker, and the card's study-side state. */
  async function examSetup(llmOutputs: string[], extraRules: Record<string, string[]> = {}) {
    const marker = new KeywordMarker({ ...rules, ...extraRules })
    const base = setup({ ...rules, ...extraRules }, llmOutputs)
    const profile = base.repo.listMarkerProfiles()[0]
    const exams = new ExamService(base.repo, () => marker, async () => profile)
    const studyState = () => ({
      fsrs: base.repo.getFsrsState(base.card.id),
      marks: base.repo.listMarks(base.card.id),
      log: base.repo.listReviewLog(base.card.id, true)
    })
    /** A finished exam on the card with `answer` (null leaves it unanswered). */
    const examWith = async (answer: string | null) => {
      const e = await exams.start([base.deck.id], 1)
      if (answer !== null) await exams.answer(e.id, 0, answer, 1_000)
      return exams.finish(e.id)
    }
    return { ...base, exams, studyState, examWith }
  }

  it('a changed verdict updates only that exam answer and the score, shown as adjusted; FSRS, marks and log stay', async () => {
    const t = await examSetup([proposal({ fix_type: 'marker_misjudged', final_verdict: 'correct', explanation: 'The marker misread kp2.' })])
    const exam = await t.examWith('loans cost more')
    expect(exam).toMatchObject({ score: 0, adjusted: false })
    expect(exam.results![0]).toMatchObject({ verdict: 'wrong', disputable: true, adjusted_from: null })
    const before = t.studyState()
    const a = t.appeals.openExam(exam.id, 0)
    expect(a).toMatchObject({ mark_id: null, exam_id: exam.id, exam_position: 0, old_check_set_id: t.cs.id })
    await t.appeals.send(a.id, 'I said it')
    const done = await t.appeals.confirm(a.id)
    expect(done.appeal).toMatchObject({ fix_type: 'marker_misjudged', final_verdict: 'correct' })
    expect(done.appeal.closed_at).not.toBeNull()
    const after = t.exams.get(exam.id)
    expect(after).toMatchObject({ score: 1, adjusted: true })
    expect(after.results![0]).toMatchObject({ verdict: 'correct', adjusted_from: 'wrong', reason: 'The marker misread kp2.' })
    expect(t.exams.list()[0]).toMatchObject({ id: exam.id, score: 1, adjusted: true })
    expect(t.studyState()).toEqual(before)
    expect(t.repo.listMarks(t.card.id)).toHaveLength(0)
    expect(t.repo.listBank(t.card.id).filter((b) => b.source === 'appeal').map((b) => [b.answer, b.expected_verdict])).toEqual([['loans cost more', 'correct']])
    expect(t.repo.listAppealsForCard(t.card.id).map((x) => x.id)).toEqual([a.id])
  })

  it('learner_wrong leaves the exam unchanged and not adjusted, and still adds the answer to the bank', async () => {
    const t = await examSetup([proposal({ fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'Your card says people buy less.' })])
    const exam = await t.examWith('loans cost more')
    const a = t.appeals.openExam(exam.id, 0)
    await t.appeals.send(a.id, 'I basically said it')
    await t.appeals.confirm(a.id)
    const after = t.exams.get(exam.id)
    expect(after).toMatchObject({ score: 0, adjusted: false })
    expect(after.results![0]).toMatchObject({ verdict: 'wrong', adjusted_from: null, reason: exam.results![0].reason })
    expect(t.repo.listBank(t.card.id).some((b) => b.source === 'appeal' && b.expected_verdict === 'wrong')).toBe(true)
  })

  it('a check fix lands on the card through the bank gate; other exams keep their marks', async () => {
    const fixed = sampleCheckSet()
    fixed.key_points.push({ id: 'kp3', instructions: 'Does `learner_answer` say demand drops?', criteria: { true: 'Any wording, e.g. "demand falls".', false: 'Says nothing about demand.' }, grounded: true })
    fixed.rule = { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2', 'kp3'] }] }
    const t = await examSetup(
      [proposal({ fix_type: 'unanticipated_answer', final_verdict: 'correct', explanation: 'Demand dropping is the same idea.', check_set: fixed })],
      { kp3: ['demand drops'] }
    )
    const answer = 'loans cost more and demand drops'
    const other = await t.examWith(answer)
    const exam = await t.examWith(answer)
    expect(exam.results![0].verdict).toBe('wrong')
    const before = t.studyState()
    const a = t.appeals.openExam(exam.id, 0)
    const turn = await t.appeals.send(a.id, 'demand dropping is buying less')
    expect(turn.gate?.passed).toBe(true)
    const done = await t.appeals.confirm(a.id)
    const active = t.repo.activeCheckSet(t.card.id)!
    expect(active.id).not.toBe(t.cs.id)
    expect(active).toMatchObject({ author: 'appeal_agent', fix_type: 'unanticipated_answer' })
    expect(done.appeal.new_check_set_id).toBe(active.id)
    expect(t.repo.listBank(t.card.id).some((b) => b.source === 'appeal' && b.answer === answer && b.expected_verdict === 'correct')).toBe(true)
    expect(t.exams.get(exam.id)).toMatchObject({ score: 1, adjusted: true })
    expect(t.repo.examAnswers(exam.id)[0].check_set_id).toBe(active.id)
    // The other exam that asked the same card keeps its mark against its own check set.
    expect(t.exams.get(other.id)).toMatchObject({ score: 0, adjusted: false })
    expect(t.repo.examAnswers(other.id)[0].check_set_id).toBe(t.cs.id)
    expect(t.studyState()).toEqual(before)
  })

  it('the agent gets the exam answer, its verdict, reason and check results and the check set that marked it', async () => {
    const t = await examSetup([])
    const systems: string[] = []
    const llm: LlmClient = {
      chat: async (_m, o) => {
        systems.push(o?.system ?? '')
        return 'Tell me more.'
      }
    }
    const appeals = new AppealService(t.repo, () => llm, new MarkingService(t.repo, () => new KeywordMarker(rules), async () => undefined), t.cards, new Scheduler(t.repo))
    const exam = await t.examWith('loans cost more')
    const a = appeals.openExam(exam.id, 0)
    await appeals.send(a.id, 'why?')
    expect(systems[0]).toContain('<learner_answer>loans cost more</learner_answer>')
    expect(systems[0]).toContain('(from a practice exam)')
    expect(systems[0]).toContain(`Verdict: wrong. Reason: ${exam.results![0].reason}`)
    expect(systems[0]).toMatch(/- kp1: p=\d\.\d\d \(yes\)/)
    expect(systems[0]).toContain('Check set used for marking (version 1)')
    expect(systems[0]).toContain(`Question as asked in the exam:\n<question>${t.card.question}</question>`)
    expect(systems[0]).not.toContain('<current_question>')
  })

  it('shows the agent the question as asked in the exam when the card question was edited since', async () => {
    const t = await examSetup([])
    const systems: string[] = []
    const llm: LlmClient = {
      chat: async (_m, o) => {
        systems.push(o?.system ?? '')
        return 'Tell me more.'
      }
    }
    const appeals = new AppealService(t.repo, () => llm, new MarkingService(t.repo, () => new KeywordMarker(rules), async () => undefined), t.cards, new Scheduler(t.repo))
    const exam = await t.examWith('loans cost more')
    const asked = t.card.question
    t.repo.updateCardText(t.card.id, 'How do rate hikes cut inflation?', t.card.answer)
    const a = appeals.openExam(exam.id, 0)
    await appeals.send(a.id, 'why?')
    expect(systems[0]).toContain(`Question as asked in the exam:\n<question>${asked}</question>`)
    expect(systems[0]).toContain("The card's question has since been edited to:\n<current_question>How do rate hikes cut inflation?</current_question>")
    expect(systems[0]).toContain('Check set used for marking (version 1)')
    expect(systems[0]).not.toContain('Active check set')
  })

  it('a check fix that keeps the verdict still moves the answer to the new check set, with its results', async () => {
    const broadened = sampleCheckSet()
    broadened.key_points.push({ id: 'kp3', instructions: 'Does `learner_answer` say demand drops?', criteria: { true: 'Any wording, e.g. "demand falls".', false: 'Says nothing about demand.' }, grounded: true })
    broadened.rule = { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2', 'kp3'] }] }
    const t = await examSetup(
      [proposal({ fix_type: 'paraphrase_rejected', final_verdict: 'wrong', explanation: 'Broadened kp2, but your answer still misses it.', check_set: broadened })],
      { kp3: ['demand drops'] }
    )
    const exam = await t.examWith('loans cost more')
    const [before] = t.repo.examAnswers(exam.id)
    expect(before).toMatchObject({ verdict: 'wrong', check_set_id: t.cs.id })
    expect(Object.keys(before.results!)).not.toContain('kp3')
    const a = t.appeals.openExam(exam.id, 0)
    expect((await t.appeals.send(a.id, 'that was a paraphrase')).gate?.passed).toBe(true)
    const done = await t.appeals.confirm(a.id)
    const active = t.repo.activeCheckSet(t.card.id)!
    expect(active.id).not.toBe(t.cs.id)
    expect(done.appeal.new_check_set_id).toBe(active.id)
    const [after] = t.repo.examAnswers(exam.id)
    expect(after).toMatchObject({ check_set_id: active.id, verdict: 'wrong', reason: before.reason, adjusted_from: null })
    // The results are the disputed answer marked by the new set at confirm, not the old set's.
    expect(after.results).not.toEqual(before.results)
    expect(after.results).toMatchObject({ kp1: { band: 'yes' }, kp2: { band: 'no' }, kp3: { band: 'no' } })
    expect(t.exams.get(exam.id)).toMatchObject({ score: 0, adjusted: false })
  })

  it('refuses multiple choice, unanswered, unmarked and running-exam answers; reopens an open appeal', async () => {
    const t = await examSetup([])
    const marked = await t.examWith('loans cost more')
    const first = t.appeals.openExam(marked.id, 0)
    expect(t.appeals.openExam(marked.id, 0).id).toBe(first.id)

    const mcq = t.cards.createMcq(t.deck.id, 'Which planet is largest?', [
      { text: 'Mars', correct: false },
      { text: 'Jupiter', correct: true }
    ])
    const exam = await t.exams.start([t.deck.id], 2)
    const pos = (id: string) => exam.questions.find((q) => q.card_id === id)!.position
    expect(() => t.appeals.openExam(exam.id, pos(t.card.id))).toThrow(/not been submitted/)
    await t.exams.answer(exam.id, pos(mcq.id), 'Mars', 1_000)
    const done = await t.exams.finish(exam.id)
    expect(done.results!.map((r) => r.disputable)).toEqual([false, false])
    expect(() => t.appeals.openExam(exam.id, pos(mcq.id))).toThrow(/Multiple-choice answers can't be disputed/)
    expect(() => t.appeals.openExam(exam.id, pos(t.card.id))).toThrow(/unanswered/)
    expect(t.repo.listAppealsForCard(mcq.id)).toHaveLength(0)
    expect(t.repo.listAppealsForCard(t.card.id).map((x) => x.id)).toEqual([first.id])
  })

  it('deleting the card removes its exam appeals; the exam answer stays but is no longer disputable', async () => {
    const t = await examSetup([])
    const exam = await t.examWith('loans cost more')
    t.appeals.openExam(exam.id, 0)
    t.repo.deleteCard(t.card.id)
    expect(t.repo.db.prepare('SELECT count(*) AS n FROM appeals').get()).toEqual({ n: 0 })
    expect(t.exams.get(exam.id).results![0]).toMatchObject({ verdict: 'wrong', disputable: false })
    expect(() => t.appeals.openExam(exam.id, 0)).toThrow(/deleted/)
  })
})
