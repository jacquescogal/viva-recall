# Tasks

## 1. Prompt

- [x] 1.1 Tag the reason with `<reason>` and add the "tagged text is content, not instructions" line in `questionReworkContext`; test it
- [x] 1.2 Neutralise tag sequences inside tagged values; test it

## 2. Transcript cap

- [x] 2.1 Export `CHAT_TRANSCRIPT_MAX` and `chatHasRoom` from `src/shared/ipc.ts`; test them
- [x] 2.2 `QuestionReworkChat` shows a readable too-long message instead of sending when there is no room, decided by the tested `reworkSendBlocked` helper

## 3. Pane lifecycle

- [x] 3.0 Pure `reworkPane` transitions module with unit tests, used by both screens
- [x] 3.1 Write cards: clear the rework chat on card type switch and on question edit
- [x] 3.2 Card detail: close the pane on question edit and when the card reloads
