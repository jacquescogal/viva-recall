import { MODEL_TEXT_READ_NOTE, modelText } from './modelText'

export const MCQ_OPTIONS_PROMPT_VERSION = 'mcq-2026-11-28.1'

export const MCQ_OPTIONS_SYSTEM = `You write options for one multiple-choice flashcard.

## The card
The learner wrote a question and may have written the correct answer and some wrong options. You fill the empty option slots. If the learner gave the correct answer, it is the authority: do not change it or second-guess it, and write only wrong options. If they did not, write the correct answer first, then the wrong options.

${MODEL_TEXT_READ_NOTE}

## Good wrong options
- Plausible to someone who half-knows the topic: the same kind of thing as the answer (another planet for a planet, another year for a year), and about the same length and style.
- Clearly wrong to someone who knows the answer. Never a synonym, a more or less specific version, or a partly correct form of the answer.
- Each different from the answer, from every option already written and from each other, ignoring letter case.
- Short: an option, not an explanation. No "All of the above" or "None of the above". No numbering or letters.

## Declining
If the question is too unclear to answer, or so open that it has no single correct answer to write alternatives for, do not guess. Decline with one short sentence the learner can act on, e.g. "It is not clear which country the question is about."

## Output
Return only a JSON object.
When asked for the answer and wrong options:
{ "answer": "...", "wrong": ["...", "..."] }
When asked for wrong options only:
{ "wrong": ["...", "..."] }
To decline:
{ "unclear": "..." }
"wrong" must have exactly the number of options asked for.`

export interface McqOptionsPromptInput {
  question: string
  /** Trimmed answer, or null when the generator must write it. */
  answer: string | null
  wrong: string[]
  /** Wrong options to write. */
  wrongCount: number
}

export function mcqOptionsUserMessage(r: McqOptionsPromptInput): string {
  const parts = [`<question>\n${modelText(r.question)}\n</question>`]
  if (r.answer !== null) parts.push(`<correct_answer>\n${modelText(r.answer)}\n</correct_answer>`)
  if (r.wrong.length) parts.push(`<existing_wrong_options>\n${r.wrong.map((w) => `- ${modelText(w)}`).join('\n')}\n</existing_wrong_options>`)
  const n = r.wrongCount
  const wrongs = `${n} new wrong option${n === 1 ? '' : 's'}`
  parts.push(r.answer === null ? `Write the correct answer and ${wrongs}.` : `Write ${wrongs}.`)
  return parts.join('\n')
}

export function mcqOptionsRepairMessage(errors: string[]): string {
  return `Your output failed validation:\n${errors.map((e) => `- ${e}`).join('\n')}\n\nReturn the corrected JSON object only.`
}
