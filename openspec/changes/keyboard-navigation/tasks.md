# Tasks

## 1. Shared key handling

- [ ] 1.1 Add `src/renderer/src/keys.ts` with `classifyKey`, `RESULT_GUARD_MS = 300`, and platform detection for ⌘ vs Ctrl; verify with `keys.test.ts` covering Enter, Shift+Enter, IME (`isComposing` / keyCode 229), `repeat`, the guard window boundary, digits 1–4, arrows, Esc and Meta/Ctrl+Enter per platform, and confirm `npm test` passes
- [ ] 1.2 Add a `useKey` hook (window listener active only while mounted, ignores `defaultPrevented`) and a `useActionRow` hook (arrow focus between enabled buttons in DOM order, stops at the ends, works from a focused container); verify with `npm run typecheck`
- [ ] 1.3 Add a `<Kbd>` hint component and `button.btn:focus-visible` / `.kbd` styles in `styles.css`; verify by tabbing through buttons in light and dark themes and seeing a clear focus ring
- [ ] 1.4 Make `DeckPicker` stop propagation of the Esc and Enter presses it handles; verify that Esc with the picker open closes only the picker

## 2. Write cards

- [ ] 2.1 Question textarea: Enter moves focus to Answer when non-empty, Shift+Enter inserts a newline, Enter on empty does nothing; verify manually
- [ ] 2.2 Answer textarea: Enter calls `requestSubmit()` when both fields have text, moves focus to Question if the Question is empty, and does nothing if the Answer is empty; verify that after submit the fields are cleared, the deck is kept and Question has focus
- [ ] 2.3 Esc ends the session (only if at least one card was written); Enter or Esc on the session review returns to writing with Question focused; add Kbd hints to Submit and End session; verify manually, including Esc with the picker open

## 3. Study flow

- [ ] 3.1 Deck screen: Enter starts the session when focus is not in the picker; session-complete / nothing-due screen: Enter goes back; add hints; verify manually
- [ ] 3.2 Answer textarea: Enter submits when non-empty, Shift+Enter inserts a newline, focus is in the textarea for each new card; verify manually across three cards
- [ ] 3.3 Record `resultAt` when a result arrives and pass the guard to every result key handler; verify that pressing Enter twice quickly after submitting leaves the result on screen
- [ ] 3.4 Wrap each result variant's actions (marked, manual, marker error) in one `useActionRow` container; focus Next via an effect when it is available, otherwise focus the container; verify ←/→/Enter on correct, wrong and unsure results, and that Enter alone on unsure records nothing
- [ ] 3.5 Number keys 1–4 apply the rating wherever `RateButtons` is shown; show "1 Again" … "4 Easy" hints; verify on manual-marking and unsure cards, and that digits do nothing on a correct result

## 4. Dispute screen

- [ ] 4.1 Focus the reply input on open and after each send; verify by pressing Dispute and typing immediately
- [ ] 4.2 ⌘/Ctrl+Enter confirms when Confirm is enabled; Esc runs `onClose`; no shortcut on "Save anyway"; add hints; verify confirm, the disabled-confirm case and Esc
- [ ] 4.3 On return to Study, Next takes focus when available; verify by closing a dispute on a wrong verdict and pressing Enter

## 5. Integration check

- [ ] 5.1 Run `npm run typecheck` and `npm test`, and confirm both pass
- [ ] 5.2 Do a mouse-free run in `npm run dev`: write three cards (one multi-line), end the session, study through correct, wrong, unsure and manual cards, dispute one and confirm, all without the mouse; record any snags in this change

## Workflow follow-up

- Run `/opsx:verify` once implemented, then `/opsx:archive` to fold `keyboard-navigation` into the main specs.
