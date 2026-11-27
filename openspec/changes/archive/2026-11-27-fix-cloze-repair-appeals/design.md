## Context

Cloze cards are derived from a note `{text, extra}`; each gap number is one card (ord = number). `CardService.editText` refuses cloze cards ("Edit this card's note instead") and redirects reverse cards to `editNote`. Repair `correct_answer`/`rewrite_question` and the appeal `answer_key_wrong` outcome all call `editText`, so on a cloze card they fail. The generator's quality-warning criteria include "it makes sense on its own weeks later", which flags cloze passages for missing context the learner wrote themselves.

## Goals / Non-Goals

**Goals:** stop context-only quality warnings on cloze cards; make repair and appeal answer fixes work on cloze cards through the note; keep reverse cards working.

**Non-Goals:** a migration for already-flagged cards (Regenerate fixes them); changing the appeal agent prompt; editing the extra from repair.

## Decisions

- **Quality rule lives in `CLOZE_CARD_NOTE`.** The system prompt stays shared; the cloze note (only sent for cloze cards) overrides how quality warnings are judged. Version bumped to `gen-2026-11-27.2`.
- **`new_passage` on `RepairOption`.** Additive optional field. `parseOptions(text, hasCheckSet, cloze)` takes only whether the card is a cloze card; for one, `correct_answer`/`rewrite_question` need a `new_passage` that `parseCloze` accepts (so it has at least one gap). `new_question`/`new_answer` are dropped there. The service then drops options whose passage `previewCloze` says would remove cards, sending them back to the assistant; `apply` checks both again.
- **Apply via `editCloze` inside `fixing`.** `editCloze(noteId, passage, extra, true)` re-derives every card. If `editCloze` reports this card unchanged, it keeps its checks, so repair also calls `regenerate` on it, inside the same transaction, so the fix always re-judges the flagged card.
- **Repair context.** `repairContext` takes an optional `note` (kind, ord, fields). A cloze card gets a section with the whole passage, extra, the shared-passage warning and the quality rule; other cards get a one-line note kind. `REPAIR_PROMPT_VERSION` bumped.
- **Appeals.** `replaceHiddenTexts(passage, texts)` replaces every hidden span's text in passage order (numbers and hints kept), or returns null when the counts differ, a text can't stand in a gap, or the passage is invalid. `clozeAnswerPassage` splits the new answer on "; " (how answer keys join spans) and calls it. `refusedOutcome` takes the note passage; `answer_key_wrong` on a cloze card is refused when that returns null (in `send`, so it goes back to the agent, and in `confirm`). Confirm applies it through `editCloze`.

## Risks / Trade-offs

- Refusing passages that delete cards rejects assistant suggestions that merge gap numbers today. Acceptable: that is a deliberate note edit, and the check disappears naturally under a one-card model.
- Raw passage syntax (`{{c1::…}}`) is shown in the repair pane; it is what the learner wrote in the note editor.
