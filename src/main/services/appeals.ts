import { z } from 'zod'
import { CheckSetSchema, validateCheckSet } from '@shared/checkSet'
import { replaceHiddenTexts } from '@shared/cloze'
import { DEFAULT_LEECH } from '@shared/leech'
import { CHECK_EDITING_FIX_TYPES, FIX_TYPES, type AppealProposal, type Card, type CheckResult, type AppealRow, type DisputedAnswer, type LeechOutcome, type RegressionResult } from '@shared/types'
import type { ExamAnswerRow, Repo } from '../db/repo'
import { lapsesOutcome, withPinned, type LeechSource } from '../domain/leech'
import { ratingForVerdict, type Scheduler } from '../domain/scheduler'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { appealContext, gateFeedback } from '../prompts/appeal'
import { withImages } from '../prompts/modelText'
import type { CardService } from './cards'
import type { MarkingService } from './marking'

export const MAX_AUTO_REVISIONS = 3
/** The bank id saveChecks gives the disputed answer, its first (and only) extra bank entry. */
const DISPUTED_BANK_ID = 'new0'

const ProposalSchema = z.object({
  fix_type: z.enum(FIX_TYPES),
  final_verdict: z.enum(['correct', 'wrong']),
  explanation: z.string().min(1),
  check_set: z.unknown().optional(),
  new_question: z.string().min(1).optional(),
  new_answer: z.string().min(1).optional()
})

export interface AppealTurn {
  appeal: AppealRow
  /** Gate result for the current proposal, when it edits checks. */
  gate: RegressionResult | null
  proposalErrors: string[]
}

/** The answer an appeal disputes, with the card and check set it was marked against. */
export interface Disputed extends DisputedAnswer {
  card_id: string
  check_set_id: string
  /** The question as it was asked in the exam; null for a study mark. */
  exam_question: string | null
}

export function parseProposal(text: string): { proposal: AppealProposal | null; errors: string[] } {
  if (!text.includes('```proposal')) return { proposal: null, errors: [] }
  let raw: unknown
  try {
    raw = extractJsonObject(text)
  } catch {
    return { proposal: null, errors: ['proposal block is not valid JSON'] }
  }
  const p = ProposalSchema.safeParse(raw)
  if (!p.success) return { proposal: null, errors: p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }
  const errors: string[] = []
  const prop = p.data as AppealProposal & { check_set?: unknown }
  if (CHECK_EDITING_FIX_TYPES.includes(prop.fix_type)) {
    const v = validateCheckSet(prop.check_set)
    if (!v.ok) errors.push(...v.errors.map((e) => `check_set ${e}`))
    else prop.check_set = v.value
  } else {
    delete prop.check_set
  }
  if (prop.fix_type === 'ambiguous_question' && !prop.new_question) errors.push('ambiguous_question needs new_question')
  if (prop.fix_type === 'answer_key_wrong' && !prop.new_answer) errors.push('answer_key_wrong needs new_answer')
  return errors.length ? { proposal: null, errors } : { proposal: prop as AppealProposal, errors }
}

export class AppealService {
  constructor(
    private repo: Repo,
    private llm: () => LlmClient,
    private marking: MarkingService,
    private cards: CardService,
    private scheduler: Scheduler,
    /** The leech settings, for reporting whether a study mark's correction made the card a leech. */
    private leech: LeechSource = () => DEFAULT_LEECH
  ) {}

  open(markId: string): AppealRow {
    const mark = this.repo.getMark(markId)
    if (!mark) throw new Error('mark not found')
    // Multiple-choice marks are deterministic: there are no checks for an appeal to reconsider.
    if (!mark.check_set_id || this.repo.getCard(mark.card_id)?.kind === 'mcq') {
      throw new Error("Multiple-choice marks can't be disputed")
    }
    return this.repo.createAppeal(markId, mark.check_set_id)
  }

  /**
   * Opens (or reopens, when one is still open) an appeal on a marked free-text answer of a finished exam,
   * judged against the check set that marked it. Exams have no marks, FSRS ratings or review log to touch.
   */
  openExam(examId: string, position: number): AppealRow {
    const exam = this.repo.getExamSession(examId)
    if (!exam) throw new Error('exam not found')
    if (!exam.finished_at) throw new Error('This exam has not been submitted')
    const q = this.repo.examAnswers(examId).find((r) => r.position === position)
    if (!q) throw new Error('No such question in this exam')
    const reason = undisputable(q, (id) => !!this.repo.getCard(id), (id) => !!this.repo.getCheckSet(id))
    if (reason) throw new Error(reason)
    return this.repo.openExamAppeal(examId, position) ?? this.repo.createAppeal(null, q.check_set_id!, { examId, position })
  }

  /** The disputed answer (from the mark or the exam answer), its card and the check set it was marked against. */
  context(a: AppealRow) {
    const disputed = this.disputed(a)
    const card = this.repo.getCard(disputed.card_id)
    if (!card) throw new Error('card not found')
    const checkSet = this.repo.getCheckSet(a.old_check_set_id ?? disputed.check_set_id)!
    return { disputed, card, checkSet }
  }

  private disputed(a: AppealRow): Disputed {
    if (a.exam_id !== null && a.exam_position !== null) {
      const q = this.repo.examAnswers(a.exam_id).find((r) => r.position === a.exam_position)
      if (!q || q.answer === null || q.verdict === null) throw new Error('exam answer not found')
      return {
        source: 'exam',
        card_id: q.card_id,
        check_set_id: q.check_set_id!,
        exam_question: q.question,
        learner_answer: q.answer,
        verdict: q.verdict,
        subtype: null,
        reason: q.reason ?? '',
        results: q.results ?? {}
      }
    }
    const mark = this.repo.getMark(a.mark_id!)
    if (!mark) throw new Error('mark not found')
    return { ...mark, source: 'study', check_set_id: mark.check_set_id!, exam_question: null }
  }

  /** Learner message → agent reply. Proposals that edit checks are gated; failures go back to the agent (max 3). */
  async send(appealId: string, text: string): Promise<AppealTurn> {
    const a = this.repo.getAppeal(appealId)
    if (!a || a.closed_at) throw new Error('appeal is not open')
    const { disputed, card, checkSet } = this.context(a)
    const system = appealContext({
      card,
      checkSet,
      mark: disputed,
      examQuestion: disputed.exam_question,
      bank: this.repo.listBank(card.id),
      pastAppeals: this.repo.listAppealsForCard(card.id)
    })
    const transcript = [...a.transcript, { role: 'user' as const, content: text }]
    let gate: RegressionResult | null = null
    let errors: string[] = []
    let proposal: AppealProposal | null = null

    for (let revision = 0; revision <= MAX_AUTO_REVISIONS; revision++) {
      const reply = await this.llm().chat(transcript, { system })
      transcript.push({ role: 'assistant', content: reply })
      const parsed = parseProposal(reply)
      errors = parsed.errors
      // The agent saw images as descriptions: a new question or answer gets its own field's image references back.
      proposal = parsed.proposal && withImages(parsed.proposal, { question: [card.question, disputed.exam_question], answer: [card.answer] })
      const refused = proposal && refusedOutcome(card, proposal, this.passageOf(card))
      if (refused) {
        errors = [refused]
        proposal = null
      }
      gate = null
      if (errors.length) {
        if (revision === MAX_AUTO_REVISIONS) break
        transcript.push({ role: 'user', content: `[system] Your proposal was invalid:\n- ${errors.join('\n- ')}\nFix it.` })
        continue
      }
      if (!proposal?.check_set) break
      gate = await this.gate(card.id, card.question, proposal, disputed.learner_answer)
      if (gate.passed || revision === MAX_AUTO_REVISIONS) break
      transcript.push({ role: 'user', content: gateFeedback(gate) })
    }
    this.repo.saveAppealTranscript(appealId, transcript, proposal)
    return { appeal: this.repo.getAppeal(appealId)!, gate, proposalErrors: errors }
  }

  /** The disputed answer joins the bank with the proposal's verdict for the gate run. */
  private async gate(cardId: string, question: string, p: AppealProposal, disputed: string) {
    const draft = CheckSetSchema.parse(p.check_set)
    const bank = [
      ...this.repo.listBank(cardId),
      { id: 'disputed', answer: disputed, expected_verdict: p.final_verdict, source: 'appeal' as const }
    ]
    return this.marking.regression(p.new_question ?? question, draft, bank, this.repo.activeCheckSet(cardId)?.json)
  }

  /**
   * Apply the confirmed proposal. For a study mark, the result also says whether the correction made the card a
   * leech (see `LeechOutcome`), like a rating's result.
   */
  async confirm(appealId: string, opts: { saveAnyway?: boolean } = {}): Promise<{ appeal: AppealRow; blocked?: RegressionResult } & LeechOutcome> {
    const a = this.repo.getAppeal(appealId)
    if (!a || a.closed_at) throw new Error('appeal is not open')
    const p = a.proposal
    if (!p) throw new Error('there is no proposal to confirm')
    const { disputed, card } = this.context(a)
    let newCheckSetId: string | null = null
    /** The disputed answer marked by the new check set, from the save's regression run. */
    let newResults: Record<string, CheckResult> | null = null

    const passage = this.passageOf(card)
    const refused = refusedOutcome(card, p, passage)
    if (refused) throw new Error(refused)
    // A cloze card's corrected answer key is its note's new passage, worked out before anything is saved.
    const clozePassage = p.fix_type === 'answer_key_wrong' && p.new_answer && passage !== null ? clozeAnswerPassage(passage, p.new_answer) : null
    if (p.fix_type === 'answer_key_wrong' && card.note?.kind === 'cloze' && !clozePassage) {
      throw new Error('This answer key can’t be applied to the cloze passage: give one new hidden text per gap, joined by "; "')
    }
    // A note card's clarified question must suit its note before anything is saved (throws, changing nothing).
    if (p.fix_type === 'ambiguous_question' && p.new_question) this.cards.clarifiedNoteFields(card, p.new_question)
    // The gate and the check save read the card's question: it changes first (put back if the checks aren't saved),
    // and once the checks are saved `clarifyQuestion` brings a reverse card's note and sibling in step.
    const clarifying = p.fix_type === 'ambiguous_question' && !!p.new_question
    if (clarifying) this.repo.updateCardText(card.id, p.new_question!, card.answer)
    /** Puts the old question back: on every path where the new checks are not saved. */
    const revert = () => {
      if (clarifying) this.repo.updateCardText(card.id, card.question, card.answer)
    }
    if (p.check_set) {
      let res: Awaited<ReturnType<CardService['saveChecks']>>
      try {
        res = await this.cards.saveChecks(card.id, p.check_set, {
          saveAnyway: opts.saveAnyway,
          author: 'appeal_agent',
          fixType: p.fix_type,
          extraBank: [{ answer: disputed.learner_answer, expected_verdict: p.final_verdict }]
        })
      } catch (e) {
        revert()
        throw e
      }
      if (res.status === 'blocked') {
        revert()
        return { appeal: a, blocked: res.regression }
      }
      if (res.status === 'invalid') {
        revert()
        throw new Error(`proposal check set is invalid: ${res.errors.join('; ')}`)
      }
      newCheckSetId = res.checkSet.id
      newResults = res.regression.entries.find((e) => e.entry.id === DISPUTED_BANK_ID)?.results ?? null
    }
    if (p.fix_type === 'ambiguous_question' && p.new_question) this.cards.clarifyQuestion(card.id, p.new_question)
    if (p.fix_type === 'ambiguous_question') this.repo.flagMarksSuspect(card.id, new Date().toISOString())
    if (p.fix_type === 'answer_key_wrong' && p.new_answer) {
      // Only a cloze card has a new passage (checked above, before the checks were saved).
      if (clozePassage !== null && card.note) {
        this.cards.editCloze(card.note.id, clozePassage, this.repo.getNote(card.note.id)?.fields.extra ?? '', true)
      } else {
        this.cards.editText(card.id, card.question, p.new_answer, true)
      }
    }

    let leech: LeechOutcome = {}
    if (a.exam_id !== null && a.exam_position !== null) {
      // Only this exam answer and the exam's score change: exams never touch FSRS or the review log.
      this.repo.overrideExamVerdict(a.exam_id, a.exam_position, p.final_verdict, p.explanation, newCheckSetId, newResults)
    } else {
      // The settings are read once, so the suspension the correction makes and the outcome reported agree.
      leech = withPinned(this.leech, () => {
        const before = this.repo.getCard(card.id)?.lapses ?? 0
        this.applyVerdict(a.mark_id!, card.id, disputed.verdict, p.final_verdict)
        const after = this.repo.getCard(card.id)?.lapses ?? 0
        return lapsesOutcome(this.repo, card.id, before, after, this.leech().threshold)
      })
    }
    this.repo.addBankEntry(card.id, disputed.learner_answer, p.final_verdict, 'appeal')
    this.repo.closeAppeal(appealId, p.fix_type, p.final_verdict, newCheckSetId)
    return { appeal: this.repo.getAppeal(appealId)!, ...leech }
  }

  /** A cloze card's note passage, or null for other cards (or a cloze note that no longer exists). */
  private passageOf(card: Card): string | null {
    if (card.note?.kind !== 'cloze') return null
    return this.repo.getNote(card.note.id)?.fields.text ?? null
  }

  /**
   * Unsure marks get their first rating; changed verdicts supersede the old rating and replay. A mark whose
   * rating the learner undid gets no rating: only the verdict change is recorded.
   */
  private applyVerdict(markId: string, cardId: string, original: string, final: 'correct' | 'wrong') {
    const grade = ratingForVerdict(final)!
    const log = this.repo.findReviewLogByMark(markId)
    if (!log && this.repo.markRatingUndone(markId)) {
      if (original !== 'unsure' && original !== final) this.repo.setMarkOverridden(markId)
      return
    }
    if (!log) {
      this.scheduler.apply(cardId, grade, 'appeal_override', markId, new Date(), this.repo.getMark(markId)?.answer_ms ?? null)
      if (original !== 'unsure') this.repo.setMarkOverridden(markId)
      return
    }
    const sameOutcome = (log.rating >= 2) === (grade >= 2)
    if (!sameOutcome) {
      this.scheduler.override(log.id, grade)
      this.repo.setMarkOverridden(markId)
    }
  }
}

/**
 * A cloze passage with its answer key replaced: `answer` is split on "; " into one text per hidden span (an answer key
 * joins them with "; "), which replace the spans in order, hints kept. Null when the counts differ or a text can't
 * stand in a gap (see `replaceHiddenTexts`).
 */
export function clozeAnswerPassage(passage: string, answer: string): string | null {
  return replaceHiddenTexts(passage, answer.split('; '))
}

/**
 * Why an outcome can't be applied to this card, or null when it can. A cloze card's question comes from its whole
 * passage, so an appeal can't rewrite it on its own; its answer key can be corrected only when the new answer has one
 * part per hidden span of `passage` (the note's passage), which replace them in order.
 */
export function refusedOutcome(
  card: Pick<Card, 'note'>,
  p: Pick<AppealProposal, 'fix_type'> & { new_answer?: string },
  passage: string | null = null
): string | null {
  if (card.note?.kind !== 'cloze') return null
  if (p.fix_type === 'ambiguous_question') {
    return 'ambiguous_question can’t be used on a cloze card: its question comes from the whole passage, so choose another outcome'
  }
  if (p.fix_type === 'answer_key_wrong' && (passage === null || clozeAnswerPassage(passage, p.new_answer ?? '') === null)) {
    return 'answer_key_wrong can’t be used on this cloze card: new_answer must give one new hidden text per gap of the passage, in order and joined by "; " (no "}}" or "::"), so choose another outcome'
  }
  return null
}

/**
 * Why an exam answer can't be disputed, or null when it can: a marked free-text answer whose card and check
 * set still exist. Multiple choice is marked by the chosen option, so there are no checks to reconsider.
 */
export function undisputable(
  q: ExamAnswerRow,
  cardExists: (id: string) => boolean,
  checkSetExists: (id: string) => boolean
): string | null {
  if (q.kind === 'mcq') return "Multiple-choice answers can't be disputed"
  if (q.answered_at === null || q.answer === null) return "An unanswered question can't be disputed"
  if (q.verdict === null) return "This answer isn't marked yet"
  if (!cardExists(q.card_id)) return 'This card has been deleted'
  if (!q.check_set_id || !checkSetExists(q.check_set_id)) return 'This card’s checks no longer exist'
  return null
}
