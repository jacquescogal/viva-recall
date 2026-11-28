# Proposal

## Why

R-040 (final): the app supports no cloze and no reverse cards, and the previous two steps removed them from the
screens, the data and the main process. The model prompts still carry their wording: the generator's cloze message
and quality rule, the repair assistant's note line, cloze rules and passage proposals, and the prompt-only note types.
None of it can be reached any more, but it is still text the agents could be sent, still code to maintain, and still
in the specs. This last step removes it, so the prompts describe only the cards the app has.

## What Changes

- **Generator**: the cloze card message, the cloze quality rule and the generator's note kind option go. Every card
  gets the plain question and answer key message. The generator prompt version is bumped.
- **Repair assistant**: the repair context loses its note input, its note line ("Note: none (a standalone card)" for
  every card today) and the cloze repair rules. Options can carry only a new question, a new answer or a check set:
  the new passage field leaves the option schema and the option type, so a passage the model writes is dropped as an
  unknown field. The repair prompt version is bumped.
- **Images in proposals**: restoring image references in proposed rewrites covers the question and answer only (no
  passage).
- **Shared types**: `NoteKind`, `NoteFields` and the option's `new_passage` are removed.
- **Prompts test**: builds every exported system prompt, user message and feedback builder, and asserts that none
  contains "cloze", "gap" or "reverse card" (case-insensitive, whole words for "gap").
- **Specs**: marking-checks drops its two cloze requirements and the cloze parts of the image requirements, and adds
  requirements for prompts naming no removed card type and for prompt versions; card-repair drops the cloze context
  ("note kind") and new passage requirements and states that options carry only question, answer and check changes;
  grade-appeals drops the answer key fixes on cloze cards.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `marking-checks`: the generator message and quality warning requirements for cloze cards are removed; the image
  requirements no longer name cloze passages; new requirements say agent prompts name no cloze, gap or reverse card,
  and that a changed prompt gets a new version recorded on generated check sets.
- `card-repair`: the cloze repair context and the "no new passage" pane requirements are removed; repair options
  carry only a new question, a new answer or a check set.
- `grade-appeals`: the answer key fixes on cloze cards requirement is removed.

## Impact

- `src/main/prompts/generator.ts`, `src/main/prompts/repair.ts`, `src/main/prompts/modelText.ts`,
  `src/main/prompts/prompts.test.ts`.
- `src/main/services/generation.ts` (no note kind option), `src/main/services/repair.ts` (option schema),
  `src/main/services/repair.test.ts`, `src/main/services/modelText.test.ts` (generator version).
- `src/shared/types.ts` (`NoteKind`, `NoteFields`, `RepairOption.new_passage`).
- `src/renderer/src/screens/Repair.test.tsx`: its "options carrying a new passage" test goes with the field.
- Check sets generated after this change record the new generator prompt version. Nothing compares prompt versions
  (no gate or calibration reads them); they are stored for traceability only.

## Assumptions

- The generator's system prompt text is unchanged; its version is still bumped because the generator prompt module's
  text changed (the cloze message is gone) and acceptance asks every changed prompt for a new version. The repair
  version is bumped because its context text changed (the note line and cloze rules are gone). The appeal,
  multiple-choice and notes-to-cards prompts do not change and keep their versions.
- New versions follow the existing date scheme: `gen-2026-11-28.1` and `repair-2026-11-28.1`.
- "gap" is matched as a whole word, case-insensitive, so the test fails on "gap" or "gaps" but would not on an
  unrelated longer word; "cloze" and "reverse card" are matched as substrings. The generator's "reversed cause and
  effect" misconception guidance is unrelated to reverse cards and stays.
- Removing `new_passage` from the option schema means the schema strips it as an unknown key (the schema is not
  strict), so an option with a passage and a valid question is still shown, without the passage, as before.
- The renderer's Repair test of passage options is outside the task's listed paths but must go: it builds an option
  with the removed field, so typecheck would fail.
- Stale scenario names in MODIFIED requirements are renamed in the main specs directly (header only), as the previous
  step did, since no delta can rename a scenario; requirement names are kept.
