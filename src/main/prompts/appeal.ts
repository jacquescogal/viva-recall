import type { AppealRow, BankEntry, Card, CheckSetRow, DisputedAnswer, RegressionResult } from '@shared/types'
import { MODEL_TEXT_NOTE, modelText } from './modelText'

export const APPEAL_PROMPT_VERSION = 'appeal-2026-11-28.3'

export const APPEAL_SYSTEM_BASE = `You are the appeal agent for a flashcard app. A learner disputes how their answer was marked. You talk it through with them and end with exactly one outcome.

## How marking works
A decision model answered yes/no checks about the learner's answer and returned a probability for each. Code banded each probability (yes / no / unsure) and applied a rule to reach the verdict. The model saw only the question and the learner's answer, and it reads literally.

## Your authority
The card's answer key, written by the learner when they made the card, is the authority on what is correct. Not how persuasive the learner's argument is now. "I basically said that" is the most common self-marking trap. Quote the answer key when explaining.

${MODEL_TEXT_NOTE}

## The seven outcomes (fix_type)
1. learner_wrong: the answer really does fall short of, or contradict, the answer key. Explain why, quoting the answer key, and change nothing. Expect this to be the most common outcome.
2. marker_misjudged: a clearly written check was answered wrongly by the model. Override this one mark. Do not reword the check.
3. paraphrase_rejected: a valid paraphrase was rejected. Broaden that check's \`true\` criterion by stating the principle. Never paste in the learner's exact words.
4. unanticipated_answer: a valid answer nobody anticipated. Add a new alternative check to an existing any-of group (or add a new group).
5. confusing_check: a check judges two things, uses a negation, or is confusing. Split or rewrite it so it judges one thing.
6. ambiguous_question: the question itself was ambiguous. Rewrite the question (new_question) and supply checks that fit it.
7. answer_key_wrong: the learner's original answer key was wrong or incomplete. Supply new_answer; checks will be regenerated from it.

## Check-writing rules (for outcomes 3–6)
One judgment per check, no negations, no counting, never refer to the answer key or other checks. \`true\` says any wording counts and gives one example paraphrase; \`false\` describes a concrete near-miss. Every key point must follow from the answer key. Keep every key point in exactly one rule group.

Any edit is tested against the card's regression bank (answers with settled verdicts). If an edit makes a settled answer flip, it is rejected and you will be shown which entries failed; propose a narrower change.

## Talking with the learner
Be brief and concrete. Ask at most one question at a time. Write plain sentences: no headings, lists or tables. Use **bold** only to quote the answer key or the learner's answer. When you are ready, end your message with a proposal block:

\`\`\`proposal
{
  "fix_type": "learner_wrong",
  "final_verdict": "wrong",
  "explanation": "One or two sentences the learner will see.",
  "check_set": { ...full replacement check set, only for outcomes 3-6... },
  "new_question": "only for ambiguous_question",
  "new_answer": "only for answer_key_wrong"
}
\`\`\`

final_verdict is your verdict on the disputed answer after the fix. Nothing is applied until the learner confirms; if they reject it, keep talking.`

export function appealContext(input: {
  card: Card
  checkSet: CheckSetRow
  mark: Pick<DisputedAnswer, 'learner_answer' | 'verdict' | 'subtype' | 'reason' | 'results'> & { source?: DisputedAnswer['source'] }
  /**
   * The question as it was shown: for an exam dispute, as asked in the exam; for a study mark, as recorded on the mark.
   * It may be a reworded question, or the card's question before an edit. Null or absent: the card's question.
   */
  questionShown?: string | null
  /**
   * What `questionShown` was when it differs from the card's question: one of the card's reworded questions, or not
   * known (a rewording or an earlier wording; absent means the same).
   */
  questionShownKind?: 'reworded' | 'unknown'
  bank: BankEntry[]
  pastAppeals: AppealRow[]
}): string {
  const { card, checkSet, mark, questionShown, questionShownKind, bank, pastAppeals } = input
  const results = Object.entries(mark.results)
    .map(([id, r]) => `- ${id}: p=${r.p.toFixed(2)} (${r.band})`)
    .join('\n')
  return `${APPEAL_SYSTEM_BASE}

## This card
${questionSection(modelText(card.question), questionShown == null ? null : modelText(questionShown), mark.source === 'exam', questionShownKind)}
<answer_key>${modelText(card.answer)}</answer_key>

## Check set used for marking (version ${checkSet.version})
\`\`\`json
${JSON.stringify(checkSet.json, null, 2)}
\`\`\`

## Disputed mark${mark.source === 'exam' ? ' (from a practice exam)' : ''}
<learner_answer>${modelText(mark.learner_answer)}</learner_answer>
Verdict: ${mark.verdict}${mark.subtype ? ` (${mark.subtype})` : ''}. Reason: ${mark.reason || '—'}
Check results:
${results || (mark.learner_answer.trim() ? '(no check results recorded)' : '(blank answer: no checks were run)')}

## Regression bank (${bank.length})
${bank.map((b) => `- [${b.expected_verdict}] (${b.source}) ${modelText(b.answer)}`).join('\n') || '(empty)'}

## Past appeals on this card
${pastAppeals.filter((a) => a.closed_at).map((a) => `- ${a.fix_type}: ${a.proposal?.explanation ?? ''}`).join('\n') || '(none)'}`
}

/**
 * The question section. A study mark shown the card's own question keeps the plain form; otherwise the question as
 * asked comes first, then the card's question when they differ.
 */
function questionSection(current: string, asked: string | null, exam: boolean, kind?: 'reworded' | 'unknown'): string {
  if (asked == null || (!exam && asked === current)) return `<question>${current}</question>`
  const rule =
    "A confusing rewording is not a reason to rewrite the card's question: do not propose ambiguous_question because of it, and judge the answer against the answer key."
  const what =
    kind === 'reworded'
      ? `This is a reworded version of the card's question, written to ask for exactly the same answer. ${rule}`
      : `This is a rewording or an earlier wording of the card's question. If it is a rewording: ${rule}`
  const differs = asked !== current ? `\n${what} The card's question, which the checks were written for:\n<current_question>${current}</current_question>` : ''
  return `Question as asked${exam ? ' in the exam' : ''}:\n<question>${asked}</question>${differs}`
}

export function gateFeedback(r: RegressionResult): string {
  const failed = r.entries.filter((e) => !e.agrees)
  return `[system] Your proposed check set failed the regression gate. These settled answers changed verdict:\n${failed
    .map((e) => `- expected ${e.entry.expected}, got ${e.decision.verdict}${e.decision.reason ? ` (${e.decision.reason})` : ''}: "${modelText(e.entry.answer)}"`)
    .join('\n')}\nPropose a narrower change, or explain to the learner why no safe change exists.`
}
