# Tasks

## 1. Key rules and shortcut registry

- [x] 1.1 Add `globalKey` and `sectionKeyLabel` to `keys.ts` (with `code` on `KeyLike`); verify with new `keys.test.ts` cases (platform modifier, digits by code and key, `?`, other modifiers, composition, repeat).
- [x] 1.2 Add `shortcuts.ts` (`SHORTCUTS`, `helpGroups`) documenting today's per-screen keys; verify with `shortcuts.test.ts` (section numbering follows the given sidebar, Everywhere group first, every existing screen listed).

## 2. Focus helpers

- [x] 2.1 In `components/keyboard.tsx`, export `isTypingTarget` (replacing `isTextField`), make `useKey` skip while a modal dialog is open unless `inDialog`, and add `useInlinePanel(open, onClose)`; verify with `keyboard.test.tsx`.
- [x] 2.2 Add `components/Dialog.tsx` (`Dialog`, `anyDialogOpen`) and `components/ShortcutsHelp.tsx`; verify with `Dialog.test.tsx` (labelled modal, first-control focus, Tab/Shift+Tab wrap, Esc closes, focus returned, window listeners suspended).

## 3. App wiring and styles

- [x] 3.1 In `App.tsx`, add the section/`?` listener, the help dialog, focus on route change and `aria-current`/title hints on the sidebar; verify with `App.test.tsx` (Ctrl+3 opens Study with Start focused, typing in Question, `?` help open/Tab/Esc, Enter on a sidebar button focuses the heading, Esc in help doesn't end a writing session, Ctrl+5 opens Settings under Jev).
- [x] 3.2 Add the "Focus baseline" section to `styles.css` (sidebar/tab inset rings, `:where()` baseline, no ring on focused headings/main, forced colours); verify in e2e: a keyboard-focused sidebar button and a card page tab button (reached with Tab only) are :focus-visible with a solid 2px outline in light and dark, and the forced-colours outline colour is the system highlight.
- [x] 3.3 Add the `shortcuts-help` e2e step and screenshot to `e2e/run.mjs` (help opens on `?`, Esc closes and returns focus); verify by reading the light and dark PNGs.

## 4. Verification

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` and `openspec validate t059-keyboard-foundation --strict` pass.
