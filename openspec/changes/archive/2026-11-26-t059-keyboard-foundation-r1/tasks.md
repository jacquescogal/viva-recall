# Tasks

## 1. Landing focus

- [x] 1.1 Add `landOn(el)` to `components/keyboard.tsx` (tabindex -1 and a landing marker only while focused; removed when focus really moves) and use it in `focusScreen`, whose early return now ignores a focused `<main>`; verify with `keyboard.test.tsx` (attribute removed after blur for main and h1, kept if it was there, kept across a window blur) and `App.test.tsx` (main focused → new h1; card page → Study → click question text → 2 chooses).
- [x] 1.2 `nothingFocused()` also returns true for `<main>` and a landing heading; verify with `keyboard.test.tsx`.

## 2. Groundwork

- [x] 2.1 Restructure `shortcuts.ts` into one block per screen (empty Library, Card page, Settings blocks; `where` is any string; groups in first-appearance order, empty ones hidden); verify with `shortcuts.test.ts`.
- [x] 2.2 `useInlinePanel` retries focusing the first field on the next animation frames when the panel renders late; verify with a `keyboard.test.tsx` case.
- [x] 2.3 Widen the `useBlockHeldEnter` comment and add checkbox and radio cases to its test.

## 3. Sidebar hint

- [x] 3.1 Add the sidebar "Shortcuts ?" button (`.nav-foot`) that opens the help; verify with `App.test.tsx` and by reading the e2e sidebar and shortcuts-help screenshots.

## 4. Verification

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t059-keyboard-foundation-r1 --strict` and `openspec validate --specs --strict` pass.
