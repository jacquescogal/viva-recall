# Design

## Context

- `mcq:generateOptions` throws `McqUnclearQuestionError` (T-026). `registerIpc` serialises every thrown error as `{ __ipcError, message }`, and the renderer's `call()` rethrows it as `ApiError(message)`. So the renderer can only recognise a decline by its message text.
- The repair chat (`RepairService`, `RepairChat`) is tied to a saved card. It loads the card, its check set and its bank from the repo and stores the session in `repair_sessions`. It is shown only for flagged or failed free-text cards.
- `McqOptionsEditor` (T-027) runs Generate with its own `useAction` and only locks its own rows. The parent screens own the question box and Submit/Save.

## Goals / Non-Goals

**Goals:**
- Let the renderer detect the decline reliably and read the reason.
- Give one rework flow that behaves the same on Write cards (never saved) and in card detail (unsaved edits).
- Close the T-027 Generate race.

**Non-Goals:**
- No change to the flagged-card repair chat, its persistence or its actions.
- No "Fix with assistant" for other generation failures (invalid replies, network errors).
- No answer or option changes from the chat.

## Decisions

### 1. Error code on IpcError
`IpcError` gets an optional `code`. `registerIpc` copies `e.code` when it is a string (`toIpcError`, exported and tested). `McqUnclearQuestionError` sets `code = MCQ_UNCLEAR_CODE` (`'mcq_unclear_question'`, in `@shared/mcq`), and its message is built by `mcqUnclearMessage(reason)` from an exported prefix. `ApiError` keeps the `code`. `mcqUnclearReason(error)` in `@shared/mcq` returns the reason when the code matches and `null` otherwise, by stripping the prefix from the message.
*Alternatives:* matching on the prefix alone (fragile, and the review asked for a code); a generic `data` payload on IpcError (more surface than one string needs).

### 2. Unsaved drafts: a lightweight, stateless question rework chat (chosen over "save first")
A new channel `repair:reworkQuestion(context, transcript)` runs one assistant turn. `context` is `{ question, answer, wrong, reason }` from the draft. `transcript` is the conversation so far, held by the renderer. An empty transcript starts with a hidden `[system]` kickoff, as repair does. The turn returns `{ transcript, options }`. The main process stores nothing.
- **Why not save first:** the draft usually can't be saved, since Generate exists to fill empty rows and an MCQ card needs an answer and a wrong option. A saved MCQ card is also `ready` and due at once, so saving an unclear question would put it in study. Repair sessions also need a card id.
- **Why the same chat in card detail:** its MCQ edits are unsaved too, and the flagged-card repair actions (checks, manual marking) don't apply to MCQ cards. One flow for both screens keeps it simple.
- **UX consistency with the repair chat:** the same `repair-pane` / `with-pane` layout (narrow-window drawer included), the "Fix with assistant" heading, the `chat` / `msg` styling, `Formatted` assistant text, option cards with a primary button, the hidden `[system]` messages and the first message arriving on open. It uses the appeal agent's model, as repair does.
- **Options:** the prompt asks only for `rewrite_question` options. `parseRewriteOptions` reuses `parseOptions` (no check set) and reports any other action as an error, and the turn retries with `optionsFeedback` at most twice (`MAX_OPTION_RETRIES`). `new_answer` is dropped. The option button reads "Use this question".
- **Accept:** the screen sets its question state to the new question and closes the pane. The editor clears its generation error whenever the `question` prop changes, so Generate is enabled again (the rows are untouched, so the request is valid).

### 3. Generate race: lock the draft and drop stale results
- The editor reports `onBusyChange(busy)` (and `false` on unmount). Author disables the question box, the card-type switch and Submit, and its form submit checks `!generating`. CardDetail's `McqEditCard` disables its question box and Save.
- Belt and braces: the editor remembers the request it sent. On reply it calls `applyGeneratedIfCurrent(sent, latestQuestion, latestDraft, result)`, a pure function in `mcqDraft.ts`. It returns `null`, and the result is dropped, when `generateRequest` for the current question and draft no longer equals the request sent. This covers a draft replaced after submit, an edited question and changed rows.
*Alternative:* a draft token or epoch on `McqDraft`. Content comparison needs no new state and catches question edits too.

### 4. Settings select
"Default multiple-choice options" becomes a `<select>` of 2, 3 and 4 that writes the same number into the config. No schema change.

## Risks / Trade-offs

- [The transcript round-trips through the renderer, so a compromised renderer could send a crafted transcript] → it only reaches the user's own model, nothing is applied server-side, and zod bounds the size (at most 40 messages of at most 20,000 characters).
- [An unsaved chat is lost on close] → the spec says so, and it matches the unsaved draft itself. Reopening starts a fresh diagnosis.
- [The reason is recovered by stripping a prefix] → the prefix and the builder share one constant in `@shared/mcq`, and a test pins the round-trip.
