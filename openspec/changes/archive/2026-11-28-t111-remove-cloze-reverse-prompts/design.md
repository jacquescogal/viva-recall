# Design

## Context

Step 3 of 3 of R-040. The previous steps removed cloze and reverse cards from the screens, the database and the main
process. What is left is prompt text and types no caller reaches: the generator's cloze card message and quality
rule and its note kind option, the repair context's note input, note line and cloze repair rules, the repair option's
new passage field (always dropped by the options parser), the passage source of `withImages`, and the prompt-only
`NoteKind` and `NoteFields` types.

## Goals / Non-Goals

**Goals:**
- No agent prompt contains cloze, gap or reverse card wording, enforced by a test over every exported builder.
- Repair options can only propose a new question, a new answer or a check set.
- Every prompt whose text changes gets a new version.

**Non-Goals:**
- Any change to the appeal, multiple-choice or notes-to-cards prompts (they have no such wording).
- Import code and its skip counts, which still name cloze rows and reverse cards on purpose.

## Decisions

- **Generator.** `generatorUserMessage(question, answer)` takes no options and always returns the plain
  question/answer key message; `generateCheckSet` loses its `opts`. `CLOZE_CARD_NOTE` and `CLOZE_QUALITY_RULE` go. The
  system prompt is unchanged. `GENERATOR_PROMPT_VERSION` becomes `gen-2026-11-28.1`.
- **Repair.** `repairContext` loses `note`, `RepairNote`, `noteText` and `CLOZE_REPAIR_RULES`. The "Note: none (a
  standalone card)." line goes too: with no notes it says nothing. `REPAIR_PROMPT_VERSION` becomes
  `repair-2026-11-28.1`.
- **Options schema.** `new_passage` leaves the zod `OptionSchema` and `RepairOption`. zod objects strip unknown keys
  by default, so a model that still writes one has it dropped, as before, without a special `delete`.
- **Images.** `withImages` and `ImageSources` lose the passage field.
- **Prompts test.** One test builds every exported string and builder of `src/main/prompts` (system prompts, user
  messages, kickoff lines, repair/feedback messages, the model text note) from a sample card, check set, mark, bank and
  markability run, and asserts that none matches `/cloze/i`, `/\bgaps?\b/i` or `/reverse card/i`. "gap" is a whole
  word so the test does not trip on unrelated words containing those letters; "reversed cause and effect" in the
  generator's misconception guidance does not contain "reverse card".
- **Versions.** Nothing compares prompt versions: they are only written to `check_sets.prompt_version` (generator)
  and asserted in tests. The regression gate, markability test and seeds do not read them, so the bumps break nothing.
- **Spec names.** Requirement names are kept. The two scenarios of MODIFIED marking-checks requirements whose names
  named cloze passages are renamed in the main spec (header only), as the previous step did, because a delta cannot
  rename a scenario and archive refuses a MODIFIED block that drops one.

## Risks / Trade-offs

- [A future prompt legitimately needs the word "gap" (e.g. "knowledge gap")] → The test would fail; it can be
  narrowed then. Today no prompt uses it.
