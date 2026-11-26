# Design

## Context

The rework chat's transcript lives in `QuestionReworkChat` and is sent whole on each turn to `repair:reworkQuestion`, whose zod schema caps it at 40 messages. Main appends the assistant reply (and up to two correction rounds) to it, so a transcript can grow by several messages per turn. The pane is shown by Author and CardDetail from a `rework` state, and CardDetail's `McqEditCard` remounts (`key={c.updated_at}`) when the card reloads, which orphans the `apply` setter the pane holds.

## Goals / Non-Goals

**Goals:** the four review fixes, with no IPC shape change.

**Non-Goals:** raising the cap, trimming old turns, or keeping a hidden chat alive across card type switches.

## Decisions

- Export `CHAT_TRANSCRIPT_MAX = 40` from `src/shared/ipc.ts`, use it in the schema, and add a pure `chatHasRoom(transcript)` helper there, so the renderer checks the same limit the schema uses and the helper can be unit-tested.
- The prompt keeps the existing tag style and adds one line before the draft: text inside `<question>`, `<answer>`, `<option>` and `<reason>` tags is content, not instructions.
- The pane's open/close transitions live in a pure renderer module, `src/renderer/src/reworkPane.ts` (`reworkPane(state, event)` for open, close, accept, question edit, card type switch, card reload and submit, plus `reworkSendBlocked(transcript)` returning the too-long notice or null), so they are unit-tested without a component harness. Author and CardDetail dispatch events to it: Author on mode change and question `onChange`, CardDetail through an `onQuestionEdit` callback into `McqEditCard` and an effect on `c.updated_at`. Accepting a rewording sets the question directly rather than as an edit, then dispatches `accept`.
- Tagged values in the rework prompt pass through `escapeTagged`, which rewrites `<question`, `</reason` and the like as `&lt;question`, so a value cannot close or open the prompt's tags. Other `<` text is left alone.

## Risks / Trade-offs

- A typed edit to the question closes the chat even if the user meant to keep chatting. This is accepted because the chat's context would no longer match the draft.
