import type { CheckSet } from '@shared/checkSet'
import type {
  BankEntry,
  BankRunEntry,
  CheckResult,
  Decision,
  MarkerProfile,
  MarkRow,
  RegressionResult,
  Thresholds
} from '@shared/types'
import type { Repo } from '../db/repo'
import { decide } from '../domain/decide'
import { DEFAULT_THRESHOLDS, STANDARD_CHECKS } from '../domain/wording'
import type { Marker, MarkerChecks } from '../marker/marker'
import { modelText } from '../prompts/modelText'

export interface Marked {
  decision: Decision
  results: Record<string, CheckResult>
}

export function checksFor(cs: CheckSet): MarkerChecks {
  const out: MarkerChecks = { ...STANDARD_CHECKS }
  for (const c of [...cs.key_points, ...cs.misconceptions, ...cs.off_target]) {
    out[c.id] = { instructions: c.instructions, criteria: c.criteria }
  }
  return out
}

const BLANK: Decision = { verdict: 'wrong', subtype: 'blank', reason: 'blank', bands: {}, missing: [] }

/** One marker request; state holds only question and learner_answer, as the model-text view (images described). */
export async function markWith(
  marker: Marker,
  question: string,
  cs: CheckSet,
  answer: string,
  t: Thresholds
): Promise<Marked> {
  if (!answer.trim()) return { decision: BLANK, results: {} }
  const probs = await marker.noul({ question: modelText(question), learner_answer: modelText(answer) }, checksFor(cs))
  const decision = decide(cs, probs, t)
  const results = Object.fromEntries(Object.entries(probs).map(([id, p]) => [id, { p, band: decision.bands[id] }]))
  return { decision, results }
}

export const thresholdsOf = (p?: MarkerProfile): Thresholds => (p ? { yes: p.t_yes, no: p.t_no } : DEFAULT_THRESHOLDS)

export class MarkingService {
  constructor(
    private repo: Repo,
    private markerFactory: () => Marker,
    private profileFactory: () => Promise<MarkerProfile | undefined>,
    private clock: () => number = () => performance.now()
  ) {}

  /**
   * Mark a study answer against the card's active check set and record it. Requires calibration.
   * With `thinkMs` (question shown → submit), the mark stores that plus the time marking took.
   * `questionShown` is the question the answer was given to (a reworded question; default the card's): the marker
   * reads it, the checks stay the card's own, and the mark records it.
   */
  async markStudyAnswer(
    cardId: string,
    answer: string,
    thinkMs: number | null = null,
    questionShown?: string
  ): Promise<{ mark: MarkRow; decision: Decision }> {
    const started = this.clock()
    const card = this.repo.getCard(cardId)
    if (!card) throw new Error('card not found')
    const cs = this.repo.activeCheckSet(cardId)
    if (!cs) throw new Error('card has no active check set')
    const profile = await this.profileFactory()
    if (!profile) throw new Error('The active marker is not calibrated. Run calibration first.')
    const question = questionShown ?? card.question
    const { decision, results } = await markWith(this.markerFactory(), question, cs.json, answer, thresholdsOf(profile))
    const mark = this.repo.insertMark({
      question_shown: question,
      card_id: cardId,
      check_set_id: cs.id,
      marker_profile_id: profile.id,
      learner_answer: answer,
      results,
      verdict: decision.verdict,
      subtype: decision.subtype,
      reason: decision.reason,
      answer_ms: thinkMs === null ? null : Math.round(thinkMs + Math.max(0, this.clock() - started))
    })
    return { mark, decision }
  }

  /** Run checks: preview only. No marks, no FSRS changes. */
  async runChecks(
    question: string,
    cs: CheckSet,
    answer: string
  ): Promise<Marked & { calibrated: boolean; thresholds: Thresholds }> {
    const profile = await this.profileFactory()
    const t = thresholdsOf(profile)
    return { ...(await markWith(this.markerFactory(), question, cs, answer, t)), calibrated: !!profile, thresholds: t }
  }

  /**
   * Regression gate: mark every bank entry under `draft`. When `compareTo` is given,
   * also report each entry's verdict under that version.
   */
  /**
   * Marks each bank answer with `draft` (and `compareTo`, for its previous verdict) against `question`, or against the
   * entry's own `question` when it has one (an appealed answer given to a reworded or earlier question).
   */
  async regression(
    question: string,
    draft: CheckSet,
    bank: (Pick<BankEntry, 'id' | 'answer' | 'expected_verdict' | 'source'> & { question?: string })[],
    compareTo?: CheckSet
  ): Promise<RegressionResult> {
    const profile = await this.profileFactory()
    const t = thresholdsOf(profile)
    const marker = this.markerFactory()
    const entries: BankRunEntry[] = await Promise.all(
      bank.map(async (b) => {
        const q = b.question ?? question
        const now = await markWith(marker, q, draft, b.answer, t)
        const prev = compareTo ? (await markWith(marker, q, compareTo, b.answer, t)).decision.verdict : undefined
        return {
          entry: { id: b.id, answer: b.answer, expected: b.expected_verdict, source: b.source },
          decision: now.decision,
          results: now.results,
          previous: prev,
          agrees: now.decision.verdict === b.expected_verdict
        }
      })
    )
    return { passed: entries.every((e) => e.agrees), entries }
  }

  /** Markability test: each seeded test answer must get its expected verdict. */
  async markability(question: string, cs: CheckSet): Promise<{ passed: boolean; reason: string | null; run: RegressionResult }> {
    const run = await this.regression(
      question,
      cs,
      cs.test_answers.map((t, i) => ({ id: `t${i}`, answer: t.answer, expected_verdict: t.expected, source: 'seeded' as const }))
    )
    if (run.passed) return { passed: true, reason: null, run }
    const fail = run.entries.find((e) => !e.agrees)!
    const ta = cs.test_answers[Number(fail.entry.id!.slice(1))]
    return { passed: false, reason: describeFailure(cs, ta.category, ta.expected, fail), run }
  }
}

function describeFailure(cs: CheckSet, category: string, expected: string, fail: BankRunEntry): string {
  const d = fail.decision
  const label =
    category === 'paraphrase'
      ? 'A correct answer worded differently'
      : category === 'misconception'
        ? 'An answer containing a misconception'
        : category === 'incomplete'
          ? 'An incomplete answer'
          : 'An off-target answer'
  if (d.verdict === 'unsure') return `${label} left the marker unsure (${d.reason})`
  if (expected === 'correct') {
    const failedKp = cs.key_points.filter((k) => d.bands[k.id] !== 'yes').map((k) => k.id)
    if (d.subtype === 'misconception') {
      const mc = cs.misconceptions.find((m) => d.bands[m.id] === 'yes')
      return `${label} tripped misconception check ${mc?.id ?? ''}`.trim()
    }
    return `${label} failed check ${failedKp.join(', ') || d.reason}`
  }
  return `${label} was marked ${d.verdict}`
}
