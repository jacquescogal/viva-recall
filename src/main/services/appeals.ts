import { z } from 'zod'
import { CheckSetSchema, validateCheckSet } from '@shared/checkSet'
import { CHECK_EDITING_FIX_TYPES, FIX_TYPES, type AppealProposal, type AppealRow, type RegressionResult } from '@shared/types'
import type { Repo } from '../db/repo'
import { ratingForVerdict, type Scheduler } from '../domain/scheduler'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { appealContext, gateFeedback } from '../prompts/appeal'
import type { CardService } from './cards'
import type { MarkingService } from './marking'

export const MAX_AUTO_REVISIONS = 3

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
    private scheduler: Scheduler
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

  private context(a: AppealRow) {
    const mark = this.repo.getMark(a.mark_id)!
    const card = this.repo.getCard(mark.card_id)!
    const checkSet = this.repo.getCheckSet((a.old_check_set_id ?? mark.check_set_id)!)!
    return { mark, card, checkSet }
  }

  /** Learner message → agent reply. Proposals that edit checks are gated; failures go back to the agent (max 3). */
  async send(appealId: string, text: string): Promise<AppealTurn> {
    const a = this.repo.getAppeal(appealId)
    if (!a || a.closed_at) throw new Error('appeal is not open')
    const { mark, card, checkSet } = this.context(a)
    const system = appealContext({
      card,
      checkSet,
      mark,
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
      proposal = parsed.proposal
      gate = null
      if (errors.length) {
        if (revision === MAX_AUTO_REVISIONS) break
        transcript.push({ role: 'user', content: `[system] Your proposal was invalid:\n- ${errors.join('\n- ')}\nFix it.` })
        continue
      }
      if (!proposal?.check_set) break
      gate = await this.gate(card.id, card.question, proposal, mark.learner_answer)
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

  /** Apply the confirmed proposal. */
  async confirm(appealId: string, opts: { saveAnyway?: boolean } = {}): Promise<{ appeal: AppealRow; blocked?: RegressionResult }> {
    const a = this.repo.getAppeal(appealId)
    if (!a || a.closed_at) throw new Error('appeal is not open')
    const p = a.proposal
    if (!p) throw new Error('there is no proposal to confirm')
    const { mark, card } = this.context(a)
    let newCheckSetId: string | null = null

    if (p.fix_type === 'ambiguous_question' && p.new_question) {
      this.repo.updateCardText(card.id, p.new_question, card.answer)
    }
    if (p.check_set) {
      const res = await this.cards.saveChecks(card.id, p.check_set, {
        saveAnyway: opts.saveAnyway,
        author: 'appeal_agent',
        fixType: p.fix_type,
        extraBank: [{ answer: mark.learner_answer, expected_verdict: p.final_verdict }]
      })
      if (res.status === 'blocked') {
        if (p.fix_type === 'ambiguous_question') this.repo.updateCardText(card.id, card.question, card.answer) // revert
        return { appeal: a, blocked: res.regression }
      }
      if (res.status === 'invalid') throw new Error(`proposal check set is invalid: ${res.errors.join('; ')}`)
      newCheckSetId = res.checkSet.id
    }
    if (p.fix_type === 'ambiguous_question') this.repo.flagMarksSuspect(card.id, new Date().toISOString())
    if (p.fix_type === 'answer_key_wrong' && p.new_answer) {
      this.cards.editText(card.id, card.question, p.new_answer, true)
    }

    this.applyVerdict(mark.id, mark.card_id, mark.verdict, p.final_verdict)
    this.repo.addBankEntry(card.id, mark.learner_answer, p.final_verdict, 'appeal')
    this.repo.closeAppeal(appealId, p.fix_type, p.final_verdict, newCheckSetId)
    return { appeal: this.repo.getAppeal(appealId)! }
  }

  /** Unsure marks get their first rating; changed verdicts supersede the old rating and replay. */
  private applyVerdict(markId: string, cardId: string, original: string, final: 'correct' | 'wrong') {
    const grade = ratingForVerdict(final)!
    const log = this.repo.findReviewLogByMark(markId)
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
