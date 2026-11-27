# Tasks

## 1. Queue helper

- [x] 1.1 `withoutCard(queue, cardId)` with index `shift` in `studyQueue.ts`; tests in `studyQueue.test.ts`

## 2. Study screen

- [x] 2.1 Bury and Suspend in the session tools row and the result action row; IPC, queue/undo/summary updates, focus
- [x] 2.2 Undo control: `aria-describedby` for the stop reason, `role="alert"` errors, in-flight lock, Ctrl/⌘+Z unclaimed when nothing to undo
- [x] 2.3 Summary line for buried/suspended counts; no bar when nothing was reviewed
- [x] 2.4 `Study.test.tsx`: the acceptance scenarios, arrow-key reach on the result, lock and Ctrl/⌘+Z

## 3. e2e

- [x] 3.1 Session tools screenshot (light and dark) in `EXPECTED_SHOTS`; keyboard walkthrough Tabs to Bury, Enter, next card shown, then unburies; `npm run e2e` passes and the shots are checked
