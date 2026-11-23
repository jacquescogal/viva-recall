# Design

## Context

- Renderer is React 18 in Electron. Screens own their state with `useState`; there is no routing library or global store. `StudyScreen` swaps to `AppealScreen` in place via `appealId`.
- The only existing keyboard handling is in `DeckPicker` (arrows / Enter / Esc on its listbox). It calls `preventDefault()` but not `stopPropagation()`.
- Tests run in Vitest with `environment: 'node'` and `include: src/**/*.test.ts`. There is no DOM test environment or React Testing Library, so component behavior can't be unit tested today. `libraryFilter.ts` sets the precedent: pure logic in a `.ts` module with a `.test.ts` beside it.
- Buttons (`button.btn`) have no focus style; only inputs and textareas have an outline.

## Goals / Non-Goals

**Goals:**
- One small, shared set of key-handling rules (Enter vs Shift+Enter, IME, repeat, guard window) used by all three screens.
- Keep the decision logic pure and unit tested, and the React wiring thin.

**Non-Goals:**
- Global app shortcuts (switching screens, a command palette).
- Rebindable keys or a shortcut settings page.
- Keyboard support for Library, Card detail, Repair, Calibration or Setup.
- Adding a DOM test environment.

## Decisions

### 1. Real DOM focus plus a roving tab index for the result row
The result row uses real `button` focus: arrows call `.focus()` on the neighboring button, and Enter falls through to the browser's native button activation (or is handled explicitly to apply the guard). We considered a "selected index" in state painted with CSS, but real focus gives screen readers, Tab and `:focus-visible` for free and leaves nothing to keep in sync.

Implementation: a `useActionRow()` hook returns a `ref` for the row container and attaches a window keydown listener while the result is shown, so arrows and 1–4 work wherever focus sits on the page (outside text fields). It finds enabled `button`s inside the container in DOM order, so it adapts automatically to whichever actions a verdict shows. No registration step.

### 2. Default focus is declared per button, not computed
Next gets `data-default`. When `rated` becomes true, Next renders and takes focus. For unsure, manual and marker-error results no button is marked default; instead focus goes to the row container itself (`tabIndex={-1}`), so Enter hits no button (spec: No default rating) while arrows still work from there. Right from the container focuses the first action and Left the last.

### 3. Pure key classifier in `src/renderer/src/keys.ts`
```
classifyKey(e, { mac, guardUntil, now }) →
  'enter' | 'newline' | 'escape' | 'confirm' | { rate: 1|2|3|4 } | 'left' | 'right' | null
```
It encodes the shared rules in one place: returns `null` for `e.isComposing` or `keyCode === 229` (IME), `e.repeat`, and Enter or digits while `now < guardUntil`; returns `newline` for Shift+Enter, and `confirm` for Meta+Enter on macOS or Ctrl+Enter elsewhere. Screens map the result to their own actions (`enter` means "advance" in Question and "submit" in Answer). A sibling `moveIndex` computes arrow movement along a row. This is the unit-tested surface (`keys.test.ts`), runnable under the existing node-environment Vitest config because it takes a plain object, not a DOM event.

### 4. Guard window as a timestamp, not a timer
When a result is set, store `guardUntil = performance.now() + 300` and pass it to the result key handlers. No `setTimeout` and no "armed" state to reset. The 300 ms value is a single exported constant (`RESULT_GUARD_MS`) so it can be tuned by feel.

### 5. Screen-level listeners are scoped to the screen, and respect `defaultPrevented`
Esc (Author, Appeal) and Enter (Study start/finish, session review) are handled by a `useKey` hook on `window` that is active only while that screen and state are mounted. The hook ignores events with `e.defaultPrevented`. `DeckPicker` already calls `preventDefault()` on its Esc / Enter, so an open picker absorbs them; we also add `stopPropagation()` there for clarity, and it ignores Enter during IME composition. On the Study start and finish screens the relevant button is autofocused so Enter activates it natively; the window handler only acts when nothing in particular has focus, so Enter on any other control (including the picker) does what that control does.

### 5a. Held Enter
An app-level capture listener (`useBlockHeldEnter`) drops auto-repeated plain Enter before buttons can activate natively. It skips text fields so held Enter still types newlines elsewhere in the app; the Write cards and Study answer boxes, where Enter acts, ignore held Enter themselves.

### 6. Textarea Enter handling stays on the element
Author's Question/Answer and Study's answer textarea get their own `onKeyDown` (not a window listener), so focus decides which handler runs. Author keeps its `<form onSubmit>` path and Enter in the Answer calls `requestSubmit()`, so both paths share the same validation.

### 7. Key hints are text inside the button
A tiny `<Kbd>` span ("↵", "1", "Esc", "⌘↵" / "Ctrl+↵") rendered inside the button label, muted styling. Platform is read from `navigator.platform` (or `userAgentData`) once. Add `button.btn:focus-visible` with the same accent outline as inputs, tested in light and dark.

## Risks / Trade-offs

- [No component tests] → Keep behavior in `keys.ts` (unit tested) and verify the wiring through a manual keyboard-only checklist in tasks. Adding jsdom/RTL is a reasonable follow-up but out of scope.
- [300 ms feels sluggish or too short] → It is one constant; tune it after real use. Only Enter and digits are blocked; arrows still work during the window.
- [`autoFocus` timing in React when Next mounts] → Use an effect keyed on `rated` / result identity that focuses via ref, not the `autoFocus` attribute, so it also fires on re-render and after returning from Appeal.
- [Window-level Esc conflicting with future modals] → Respecting `defaultPrevented` means any future modal that handles Esc wins automatically.
- [Appeal reply box is an `<input>`] → Enter already sends via the form. No Shift+Enter newline there; accepted for short chat replies.

## Migration Plan

Renderer-only and additive. Mouse behavior is unchanged. Rollback is reverting the commit.
