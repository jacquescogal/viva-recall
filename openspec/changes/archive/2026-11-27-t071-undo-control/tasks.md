# Tasks

## 1. Building blocks

- [x] 1.1 `keys.ts`: `'undo'` key action (mod+Z, no Shift/Alt), tested
- [x] 1.2 `studyQueue.ts`: `unrequeue(queue, index)`, tested
- [x] 1.3 `shortcuts.ts`: Study block lists MOD+Z, tested

## 2. Study screen

- [x] 2.1 Session undo stack, Undo rating control (session and summary) and Ctrl/⌘+Z in `Study.tsx` / `StudySummary.tsx`, tested in `Study.test.tsx`

## 3. Carry-overs

- [x] 3.1 `appealOutcome` skips undone entries; `selfRate` needs an unsure mark; Card page Review log gap and dash, tested

## 4. End to end

- [x] 4.1 Keyboard walkthrough: Ctrl/⌘+Z on a result brings the question back; Ctrl/⌘+Z in the answer box undoes nothing; default menu check
- [x] 4.2 npm test, typecheck, lint, e2e; screenshots checked
