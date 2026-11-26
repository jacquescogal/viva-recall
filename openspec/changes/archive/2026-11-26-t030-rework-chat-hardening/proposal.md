# Proposal

## Why

The T-029 review of the question rework chat (R-014) found four rough edges: the generator's decline reason is pasted into the system prompt untagged, so text in it could read as instructions; switching card type on Write cards and back restarts the chat with a new model turn nobody asked for; a long conversation fails with a raw validation error once the transcript passes the 40-message IPC cap; and the pane can outlive the question it was opened for, so an accepted rewording can land in a draft that was replaced (card reload) or overwrite one the user has since edited.

## What Changes

- The rework prompt wraps the generator's reason in `<reason>` tags and tells the model that text inside the draft's tags is content to work on, not instructions.
- The renderer knows the transcript cap. When a send would exceed it, the chat shows a readable "this conversation is too long, close and reopen" message instead of calling the model and surfacing a zod error.
- Write cards clears the rework chat when the card type is switched, so switching back does not start a new chat.
- The rework pane closes when the user edits the question it was opened for, and in card detail when the card reloads.

## Capabilities

### New Capabilities

### Modified Capabilities
- `card-repair`: the question rework prompt tags the reason and marks tagged text as content; a too-long conversation gets a readable message.
- `multiple-choice-cards`: the rework pane closes on card type switch, question edit and card reload.

## Impact

`src/main/prompts/repair.ts`, `src/shared/ipc.ts` (exported transcript cap), `src/renderer/src/screens/Repair.tsx`, `Author.tsx`, `CardDetail.tsx`. No IPC shape or storage change.

## Assumptions

- "Before the cap" is read as: the check runs when the user sends, and the message appears when the new transcript (with the user's message) would exceed the 40-message limit. The user's text stays in the box, and the chat is not sent.
- Switching card type discards the rework chat entirely (as closing it does), rather than keeping it hidden. Switching back shows the editor without the pane, and the user can press Fix with assistant again after another unclear-question error.
- Ending the Write cards session also hides the pane, and that path is unchanged here because it is out of the task's scope.
