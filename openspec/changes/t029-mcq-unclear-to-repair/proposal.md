# Proposal

## Why

When the generator declines a multiple-choice question as too unclear, the editor shows the reason and leaves the user stuck: they have to guess a better wording alone. The repair assistant ("Fix with assistant") already helps rework flagged cards. This change hands the unclear-question error to the same kind of chat, so the user can rework the question and try Generate again. The renderer only gets the decline as a message string today, so it needs a stable code to spot it. The T-027 review also found a race: Submit/Save and the question box stay enabled while Generate is busy, so a late result can fill the next draft or re-dirty a saved one.

## What Changes

- The unclear-question decline from `mcq:generateOptions` reaches the renderer with a stable error code (`mcq_unclear_question`), and the model's reason can be read from it. Other failures carry no code.
- When generation fails with that code, the editor's error offers **Fix with assistant**, both on Write cards (unsaved draft) and in multiple-choice card detail.
- Fix with assistant opens a **question rework chat** in the same docked pane and style as the repair chat. Its first assistant message arrives without the user typing anything, and the assistant gets the question, the draft's answer and wrong options, and the generator's reason as context. The assistant offers 1–4 reworded questions as one-click options. The user can also chat.
- Choosing a reworded question puts it in the draft's question box, closes the chat and clears the error. The rows are unchanged and nothing is saved, so Generate can be retried straight away.
- While Generate is busy, the question box, the card-type switch and Submit/Save are disabled, and Enter does not submit. A generation result that arrives for a draft that has since changed or been replaced is dropped.
- Settings: "Default multiple-choice options" becomes a 2/3/4 select instead of a number input (optional item from the T-027 review; same stored values).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `multiple-choice-cards`: the unclear-question decline carries a stable code; failed generation offers Fix with assistant for unclear questions; the draft is locked while generating and stale results are dropped; card detail shows the question rework chat (not the flagged-card repair assistant) for multiple-choice cards.
- `card-repair`: adds the question rework chat for multiple-choice drafts, which works on unsaved text and applies nothing on its own.

## Impact

- `src/shared/ipc.ts` (`IpcError.code`, new `repair:reworkQuestion` channel), `src/shared/mcq.ts` (code and reason helpers), `src/shared/types.ts`.
- `src/main/ipc.ts` (error serialisation keeps the code), `src/main/services/mcqOptions.ts` (error code), `src/main/services/repair.ts` and `src/main/prompts/repair.ts` (question rework turn and prompt).
- `src/renderer/src/api.ts` (`ApiError.code`), `src/renderer/src/mcqDraft.ts` (stale-result guard), `src/renderer/src/components/McqOptionsEditor.tsx`, `src/renderer/src/screens/Repair.tsx`, `Author.tsx`, `CardDetail.tsx`, `Setup.tsx`.
- No database or migration changes. The question rework chat uses the appeal agent's model and key, as the repair chat does.

## Assumptions

- **Unsaved drafts get a lightweight chat.** No human was available, so I chose a stateless chat on the unsaved text over "save first". A multiple-choice draft that needs Generate usually has empty rows, so it can't be saved as a valid card, and saving a card just to fix its question would put it in study. The chat isn't stored: closing it discards the transcript, the same way closing the editor discards the draft. Card detail uses the same chat, because its edits are unsaved too.
- **Rewording only.** The rework chat offers only `rewrite_question` options with a new question. Any `new_answer` the model adds is ignored, because the answer row is the user's (repair's rule that answer changes are only ever offered). The rows are never changed by the chat.
- **Stale results are found by content.** A generation result is applied only if the draft's question and rows would still produce the same request that was sent. This covers a replaced draft, an edited question and changed rows, without an extra draft token.
