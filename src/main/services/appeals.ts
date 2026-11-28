import { z } from 'zod'
import { CheckSetSchema, validateCheckSet } from '@shared/checkSet'
import { DEFAULT_LEECH } from '@shared/leech'
import { CHECK_EDITING_FIX_TYPES, FIX_TYPES, type AppealProposal, type CheckResult, type AppealRow, type DisputedAnswer, type LeechOutcome, type RegressionResult, type ShownQuestion } from '@shared/types'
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
  /**
   * The question as it was shown: an exam's snapshot, or the question a study mark recorded (a reworded question or
   * the card's question then). Null for a study mark made before marks recorded it.
   */
  question_shown: string | null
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

  /**
   * The disputed answer (from the mark or the exam answer), its card, the check set it was marked against, and the
   * question shown when it differs from the card's question (see ShownQuestion).
   */
  context(a: AppealRow) {
    const disputed = this.disputed(a)
    const card = this.repo.getCard(disputed.card_id)
    if (!card) throw new Error('card not found')
    const checkSet = this.repo.getCheckSet(a.old_check_set_id ?? disputed.check_set_id)!
    const text = disputed.question_shown
    const shown: ShownQuestion | null =
      text == null || text === card.question
        ? null
        : { text, kind: this.repo.listVariants(card.id).some((v) => v.text === text) ? 'reworded' : 'unknown' }
    return { disputed, card, checkSet, shown }
  }

  private disputed(a: AppealRow): Disputed {
    if (a.exam_id !== null && a.exam_position !== null) {
      const q = this.repo.examAnswers(a.exam_id).find((r) => r.position === a.exam_position)
      if (!q || q.answer === null || q.verdict === null) throw new Error('exam answer not found')
      return {
        source: 'exam',
        card_id: q.card_id,
        check_set_id: q.check_set_id!,
        question_shown: q.question,
        learner_answer: q.answer,
        verdict: q.verdict,
        subtype: null,
        reason: q.reason ?? '',
        results: q.results ?? {}
      }
    }
    const mark = this.repo.getMark(a.mark_id!)
    if (!mark) throw new Error('mark not found')
    return { ...mark, source: 'study', check_set_id: mark.check_set_id!, question_shown: mark.question_shown }
  }

  /** Learner message → agent reply. Proposals that edit checks are gated; failures go back to the agent (max 3). */
  async send(appealId: string, text: string): Promise<AppealTurn> {
    const a = this.repo.getAppeal(appealId)
    if (!a || a.closed_at) throw new Error('appeal is not open')
    const { disputed, card, checkSet, shown } = this.context(a)
    const system = appealContext({
      card,
      checkSet,
      mark: disputed,
      questionShown: disputed.question_shown,
      questionShownKind: shown?.kind,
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
      proposal = parsed.proposal && withImages(parsed.proposal, { question: [card.question, disputed.question_shown], answer: [card.answer] })
      gate = null
      if (errors.length) {
        if (revision === MAX_AUTO_REVISIONS) break
        transcript.push({ role: 'user', content: `[system] Your proposal was invalid:\n- ${errors.join('\n- ')}\nFix it.` })
        continue
      }
      if (!proposal?.check_set) break
      gate = await this.gate(card.id, card.question, proposal, disputed.learner_answer, disputed.question_shown)
      if (gate.passed || revision === MAX_AUTO_REVISIONS) break
      transcript.push({ role: 'user', content: gateFeedback(gate) })
    }
    this.repo.saveAppealTranscript(appealId, transcript, proposal)
    return { appeal: this.repo.getAppeal(appealId)!, gate, proposalErrors: errors }
  }

  /**
   * The disputed answer joins the bank with the proposal's verdict for the gate run, marked against the question it
   * was given to (`shown`), unless the proposal rewrites the question.
   */
  private async gate(cardId: string, question: string, p: AppealProposal, disputed: string, shown: string | null) {
    const draft = CheckSetSchema.parse(p.check_set)
    const bank = [
      ...this.repo.listBank(cardId),
      { id: 'disputed', answer: disputed, expected_verdict: p.final_verdict, source: 'appeal' as const, ...disputedQuestion(p, shown) }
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

    // The gate and the check save read the card's question: it changes first (put back if the checks aren't saved),
    // and once the checks are saved `clarifyQuestion` keeps it.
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
          extraBank: [{ answer: disputed.learner_answer, expected_verdict: p.final_verdict, ...disputedQuestion(p, disputed.question_shown) }]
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
    if (p.fix_type === 'answer_key_wrong' && p.new_answer) this.cards.editText(card.id, card.question, p.new_answer, true)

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
 * The question the gate marks the disputed answer against, as a bank entry's `question`: the question shown, unless
 * the proposal rewrites the question (then the run's question, the new one). Nothing when no question was recorded.
 */
function disputedQuestion(p: AppealProposal, shown: string | null): { question?: string } {
  return p.new_question || shown == null ? {} : { question: shown }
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
