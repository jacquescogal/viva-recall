# Tasks

## 1. Shared key handling

- [x] 1.1 Add `src/renderer/src/keys.ts` with `classifyKey`, `RESULT_GUARD_MS = 300`, and platform detection for ⌘ vs Ctrl; verify with `keys.test.ts` covering Enter, Shift+Enter, IME (`isComposing` / keyCode 229), `repeat`, the guard window boundary, digits 1–4, arrows, Esc and Meta/Ctrl+Enter per platform, and confirm `npm test` passes
- [x] 1.2 Add a `useKey` hook (window listener active only while mounted, ignores `defaultPrevented`) and a `useActionRow` hook (arrow focus between enabled buttons in DOM order, stops at the ends, works from a focused container); verify with `npm run typecheck`
- [x] 1.3 Add a `<Kbd>` hint component and `button.btn:focus-visible` / `.kbd` styles in `styles.css`; verify by tabbing through buttons in light and dark themes and seeing a clear focus ring
- [x] 1.4 Make `DeckPicker` stop propagation of the Esc and Enter presses it handles; verify that Esc with the picker open closes only the picker

## 2. Write cards

- [x] 2.1 Question textarea: Enter moves focus to Answer when non-empty, Shift+Enter inserts a newline, Enter on empty does nothing; verify manually
- [x] 2.2 Answer textarea: Enter calls `requestSubmit()` when both fields have text, moves focus to Question if the Question is empty, and does nothing if the Answer is empty; verify that after submit the fields are cleared, the deck is kept and Question has focus
- [x] 2.3 Esc ends the session (only if at least one card was written); Enter or Esc on the session review returns to writing with Question focused; add Kbd hints to Submit and End session; verify manually, including Esc with the picker open

## 3. Study flow

- [x] 3.1 Deck screen: Enter starts the session when focus is not in the picker; session-complete / nothing-due screen: Enter goes back; add hints; verify manually
- [x] 3.2 Answer textarea: Enter submits when non-empty, Shift+Enter inserts a newline, focus is in the textarea for each new card; verify manually across three cards
- [x] 3.3 Record `resultAt` when a result arrives and pass the guard to every result key handler; verify that pressing Enter twice quickly after submitting leaves the result on screen
- [x] 3.4 Wrap each result variant's actions (marked, manual, marker error) in one `useActionRow` container; focus Next via an effect when it is available, otherwise focus the container; verify ←/→/Enter on correct, wrong and unsure results, and that Enter alone on unsure records nothing
- [x] 3.5 Number keys 1–4 apply the rating wherever `RateButtons` is shown; show "1 Again" … "4 Easy" hints; verify on manual-marking and unsure cards, and that digits do nothing on a correct result

## 4. Dispute screen

- [x] 4.1 Focus the reply input on open and after each send; verify by pressing Dispute and typing immediately
- [x] 4.2 ⌘/Ctrl+Enter confirms when Confirm is enabled; Esc runs `onClose`; no shortcut on "Save anyway"; add hints; verify confirm, the disabled-confirm case and Esc
- [x] 4.3 On return to Study, Next takes focus when available; verify by closing a dispute on a wrong verdict and pressing Enter

## 5. Integration check

- [x] 5.1 Run `npm run typecheck` and `npm test`, and confirm both pass
- [x] 5.2 Do a mouse-free run in `npm run dev`: write three cards (one multi-line), end the session, study through correct, wrong, unsure and manual cards, dispute one and confirm, all without the mouse; record any snags in this change
  - Done against the built renderer in headless Chromium with a mocked backend: 33 scripted keyboard-only checks pass (31 in the main run, 2 on the dispute screen) (writing, Esc/picker, start/finish, double-Enter guard, arrows, no default on unsure, 1–4 ratings, dispute focus/Esc/Ctrl+Enter), and the focus ring was checked in light and dark. The same run was then done by the user in the real Electron app with live marking.

## Workflow follow-up

- Run `/opsx:verify` once implemented, then `/opsx:archive` to fold `keyboard-navigation` into the main specs.
