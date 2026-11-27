## Why

A cloze card written from the learner's own notes ("The price of one apple at FairPrice is {{c1::$5}}") passed its markability test but was flagged anyway: the generator judged the gap passage as a standalone question and warned that it lacked context (which apple, when). The repair assistant repeated the complaint, and its "Clarify the cloze" fix failed with "Edit this card's note instead", because repair (and the appeal answer-key fix) edit a cloze card's text directly, which is refused. The learner sees the whole passage, so the flag is noise and the offered fix can't work.

## What Changes

- Generator: the cloze card note says how quality warnings apply to a cloze passage with one or more gaps. Warn only when a gap has no single clear fill-in given the visible passage (an ambiguous gap, a hint that contradicts the answer). Never warn that the passage lacks context, dates, sources or qualifiers. Accuracy warnings are unchanged. The generator prompt version is bumped.
- Repair context for a cloze card names the note kind and includes the whole passage and its extra, and says fixes change the passage all of the note's cards share. The repair prompt applies the same quality rule. Standalone and reverse cards get a note-kind line too.
- Repair `correct_answer` and `rewrite_question` options on a cloze card carry a whole `new_passage`. It must parse as a cloze passage with at least one gap, and must not delete any of the note's cards. It is applied through the note's cloze edit inside the existing fixing marker, and this card's checks are regenerated even when its own text is unchanged. The repair pane shows "New passage" and the hint "Changes the passage, then regenerates the checks for its gaps".
- Appeals: `answer_key_wrong` on a cloze card splits the new answer on "; " and, when it has exactly one part per hidden span of the passage, replaces the spans' texts in order (hints kept) through the note's cloze edit. Otherwise the outcome is refused like `ambiguous_question`: sent back to the agent as invalid, and refused at confirm.
- New shared helper `replaceHiddenTexts(passage, texts)` in `src/shared/cloze.ts`.
- Reverse cards keep working through their existing note redirect, now covered by a repair `rewrite_question` test.

Existing flagged cloze cards are fixed by choosing Regenerate in the repair pane, which uses the new generator prompt. There is no migration.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `marking-checks`: quality warnings on cloze cards.
- `card-repair`: cloze card context and passage fixes.
- `grade-appeals`: answer-key fixes on cloze cards.
- `cloze-cards`: repair and appeal fixes go through the note's passage.

## Impact

- `src/main/prompts/generator.ts`, `src/main/prompts/repair.ts` (prompt versions bumped)
- `src/main/services/repair.ts`, `src/main/services/appeals.ts`
- `src/shared/cloze.ts` (new helper), `src/shared/types.ts` (additive `new_passage` on `RepairOption`)
- `src/renderer/src/screens/Repair.tsx`
- Tests next to each.

## Assumptions

- Changes stay passage-level, because cloze passages are planned to become one card with all gaps answered together (a follow-up task). Nothing here depends on a card's gap number.
- A repair passage fix is refused when the note's cloze edit would delete any of its cards (checked with the cloze preview): a one-click repair should never drop cards and their history. Removing a gap stays a deliberate note edit. Under a one-card model this check never fires.
- A repair passage fix keeps the note's extra as it is; the assistant proposes only the passage.
- When a passage fix leaves this card's own text unchanged by the cloze edit rules (only the text around its gaps changed), the card is still regenerated, so its flag is re-judged with the new passage. Other cards of the note follow the normal cloze edit rules.
- On a cloze card, `new_question` and `new_answer` on repair options are ignored; `new_passage` is required for `correct_answer` and `rewrite_question`.
- The appeal agent's prompt is not changed: an `answer_key_wrong` that can't be applied is sent back with a reason, as `ambiguous_question` already is.
- On today's notes with several gap numbers, a card's answer covers only its own number's spans, so `answer_key_wrong` there is usually refused (fewer parts than spans). That is the intended passage-level rule.
