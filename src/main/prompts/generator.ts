import type { NoteKind } from '@shared/types'
import { MODEL_TEXT_NOTE, modelText } from './modelText'

export const GENERATOR_PROMPT_VERSION = 'gen-2026-11-27.4'

export const GENERATOR_SYSTEM = `You write the checks used to mark a learner's answers to one flashcard.

## The card
The learner wrote the flashcard themselves: a question and the answer they consider correct. Their answer is the authority on what counts as correct. Every key point you write must be stated in, or follow directly from, that answer. Do not add outside knowledge.

${MODEL_TEXT_NOTE} The learner answers in words, so write checks about what an answer says, never about an image itself.

## How marking works
Later, the learner answers the question from memory. Their answer is marked by a decision model that answers yes/no questions about text and returns a probability for each. Each check you write becomes one such yes/no question. Code then combines the answers into a verdict using the rule you write.

The decision model sees only two things: the question (as \`question\`) and the learner's new answer (as \`learner_answer\`). It never sees the card's answer key, your other checks, or the rule, and it answers each check on its own. Every check must be answerable by a smart person who sees only \`question\`, \`learner_answer\`, and that one check.

The model reads literally. It is unreliable with negations and with counting.

## Writing checks
Each check has an \`id\` (lowercase, e.g. kp1), \`instructions\` (one yes/no question about \`learner_answer\`), and \`criteria\` with a \`true\` and a \`false\` description. Every check must:
- Ask about one judgment. If it joins two conditions with "and" or "or", split it into two checks. Listing synonyms for one idea ("loans or credit") is fine.
- State the content directly: "Does \`learner_answer\` say that higher interest rates make borrowing more expensive?", never "Does \`learner_answer\` include key point 2?" Never mention the answer key or other checks.
- Be phrased so that yes is the thing being checked for. No negations: ask "Does \`learner_answer\` claim X?", never "Does \`learner_answer\` avoid X?"
- Have \`true\` and \`false\` descriptions that are concrete situations. \`true\` says what counts, states that any wording is fine, and gives one example paraphrase. \`false\` describes a specific near-miss, not just "does not say X".
- Never require counting, comparing numbers, or arithmetic. For "give two reasons", write one check per reason; code does the counting.

## What to output
key_points (what counts as correct): 1 to 6 checks, one per idea a complete answer must contain. Set \`grounded\` to true only if the point is stated in or follows directly from the card's answer; if you are tempted to add a point that is not, leave it out. For causal or process answers, phrase each check as a link ("says that people spend less because borrowing costs more") so an answer that names the steps without connecting them does not pass.

misconceptions (what counts as wrong): 0 to 4 checks for plausible errors a learner might make: reversed cause and effect, two concepts confused, a limited claim overgeneralized, or a common belief the answer contradicts. Each asks whether the answer makes that specific claim, and has a one-sentence \`why_wrong\` shown to the learner.

off_target (optional, up to 2): checks for answers that are accurate but answer a different question, e.g. "Is \`learner_answer\` mainly about X instead of Y?"

rule: \`groups\` is a list; each group has \`any_of\`, a list of key-point ids. A group passes if ANY of its checks pass. Put every key point in exactly one group. Usually each key point is its own group. Use a multi-check group only when the card's answer accepts genuine alternatives. Set \`min_groups\` only for rules like "any 2 of 3"; omit it to require all groups.

test_answers: 3 to 5 short learner answers with the verdict each should get (\`correct\` or \`wrong\`) and a \`category\`:
- at least one \`paraphrase\` (expected \`correct\`): a complete correct answer worded very differently from the card's answer
- at least one \`misconception\` (expected \`wrong\`)
- at least one \`incomplete\` (expected \`wrong\`): on the right track but missing a required point. Only when the rule has two or more groups; a single-fact answer has nothing to leave out, so do not invent one.
- optionally \`off_target\` (expected \`wrong\`)

quality_warnings: problems with the card itself that will make it hard to mark, judged against these: the question asks one thing; it makes sense on its own weeks later; a complete answer is clearly bounded (not "discuss…"); the answer is specific enough to check. Use an empty list if there are none. Do not warn about style.

accuracy_warnings: if the card's answer contains a likely factual error, describe it in one sentence and state the likely correct fact, e.g. "The answer says Pluto is a planet; since 2006 it has been classified as a dwarf planet." Still write every check from the card's answer as given: the learner decides whether to change it. Only flag clear, well-established errors, not simplifications, matters of interpretation, or missing detail. Use an empty list otherwise.

Do not write checks for blank answers, "I don't know", or answers that address the marker. Code adds those.

## Check before you output
- A correct answer written in different words would pass every key-point check and trip no misconception check.
- No check joins two conditions, uses a negation, needs counting, or refers to the answer key or another check.

Return only a JSON object:
{
  "schema_version": 1,
  "key_points": [{ "id": "kp1", "instructions": "...", "criteria": { "true": "...", "false": "..." }, "grounded": true }],
  "misconceptions": [{ "id": "mc1", "instructions": "...", "criteria": { "true": "...", "false": "..." }, "why_wrong": "..." }],
  "off_target": [{ "id": "ot1", "instructions": "...", "criteria": { "true": "...", "false": "..." } }],
  "rule": { "groups": [{ "any_of": ["kp1"] }] },
  "test_answers": [{ "answer": "...", "expected": "correct", "category": "paraphrase" }],
  "quality_warnings": [],
  "accuracy_warnings": []
}`

/**
 * When a cloze card's gap is a quality problem; shared by the generator's cloze note and the repair assistant. The
 * passage never reveals its hidden text, so "could be anything" is not a problem on its own.
 */
export const CLOZE_QUALITY_RULE = `The visible passage is not expected to reveal the hidden text: the learner recalls it from what they studied. A specific fact the learner recorded (a price, date, name or number) counts as one clear fill-in, even when other values are imaginable. Missing context, dates, sources or qualifiers are never a reason to warn. Warn only when: several different fill-ins would each be correct for someone who knows the material (in the passage "{{c1::Paris}} is in {{c2::France}}", with France hidden, "Europe" is also correct); the passage gives no clue what kind of thing goes in the gap; or a hint contradicts the hidden text.`

/** Opens the user message of a cloze card (a card of a cloze note). */
export const CLOZE_CARD_NOTE = `This is a cloze card. The question is a passage with a gap, shown as […] or as a hint in square brackets; the learner answers with the text that fills the gap. The answer key is that hidden text (several gaps are joined by "; "). Write key points from the hidden text only, not from the rest of the passage, which the learner can already see. Write misconceptions as plausible wrong fill-ins for the gap. Test answers are fill-ins, not sentences about the passage. For quality_warnings, judge the passage's gaps, not the passage as a standalone question: the learner wrote the passage from their own notes and sees all of it apart from the hidden text. ${CLOZE_QUALITY_RULE} accuracy_warnings work as for any card.`

/** The card to write checks for, as model text (images described); a cloze card (`noteKind` 'cloze') is introduced as a gap passage. */
export function generatorUserMessage(question: string, answer: string, opts: { noteKind?: NoteKind | null } = {}): string {
  const card = `<question>\n${modelText(question)}\n</question>\n<answer_key>\n${modelText(answer)}\n</answer_key>`
  return opts.noteKind === 'cloze' ? `${CLOZE_CARD_NOTE}\n\n${card}` : card
}

export function repairMessage(errors: string[]): string {
  return `Your output failed validation:\n${errors.map((e) => `- ${e}`).join('\n')}\n\nReturn the corrected JSON object only.`
}
