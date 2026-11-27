## 1. Generator

- [x] 1.1 Add the cloze quality-warning rule to `CLOZE_CARD_NOTE`, bump `GENERATOR_PROMPT_VERSION`, prompt test and generation test (cloze card without quality warnings becomes ready)

## 2. Shared helper

- [x] 2.1 Add `replaceHiddenTexts(passage, texts)` to `src/shared/cloze.ts` with tests

## 3. Repair

- [x] 3.1 Repair context: note kind; for cloze the whole passage, extra, shared-passage note and quality rule; bump `REPAIR_PROMPT_VERSION`
- [x] 3.2 `new_passage` option field: parse and validate for cloze cards; apply through `editCloze` inside `fixing`, regenerating this card
- [x] 3.3 Repair pane shows "New passage" and the passage hint; component test
- [x] 3.4 Tests: the reported case end to end, invalid passages, reverse `rewrite_question`

## 4. Appeals

- [x] 4.1 `answer_key_wrong` on a cloze card through `replaceHiddenTexts` + `editCloze`; refused in `send` and `confirm` when the parts don't match the hidden spans; tests
