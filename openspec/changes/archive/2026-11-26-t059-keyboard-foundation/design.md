# Design

## Context

Keyboard rules live in two places today: `keys.ts` (pure classifiers: `classifyKey`, `choiceKey`, `moveIndex`)
and `components/keyboard.tsx` (DOM hooks: `useKey`, `useActionRow`, `useBlockHeldEnter`, a private
`isTextField`). Every screen listens on `window` through `useKey`; the dispute screen does so in the capture
phase. `App.tsx` owns the route and renders the sidebar; screens set their own default focus with `autoFocus` or
mount effects (Study Start session, Write cards Question) or once data has loaded (dispute reply box). There is
no modal dialog anywhere yet; "dialogs" so far are inline `.confirm` panels.

## Goals / Non-Goals

**Goals:** a small, documented API the six area tasks can reuse without re-deciding focus rules; the global
behaviour in the specs; no change to any existing keyboard-navigation requirement.

**Non-Goals:** converting per-screen panels to `useInlinePanel` or `Dialog` (each area task does its own); the
full keyboard-only e2e walkthrough (T-066); a visible on-screen button for the help.

## Decisions

### Helper API (for the area tasks)

- `keys.ts` — `globalKey(e, { mac }): { section: number } | 'help' | null`. Pure. Section: the platform modifier
  (⌘ on macOS, Ctrl elsewhere) with no other modifier and a digit 1–9 read from `e.code` (`Digit3`) or `e.key`.
  Help: `?` with no ⌘/Ctrl/Alt. Composition and auto-repeat return null, as in `classifyKey`.
  `sectionKeyLabel(n, mac)` gives "⌘3" / "Ctrl+3".
- `components/keyboard.tsx` — `isTypingTarget(el)`: true for enabled text-entry inputs (not checkbox, radio,
  button, submit, reset, range, color, file, image), textareas, selects, contenteditable elements and
  role=combobox. Replaces the private `isTextField` in `useBlockHeldEnter` and `useActionRow`.
  `useInlinePanel(open, onClose)` returns a ref for the panel. When `open` turns true it remembers the focused
  element (the trigger) and focuses the panel's first field (input/textarea/select, else first focusable). Esc
  inside the panel (or with nothing focused) calls `onClose` unless another handler already claimed it. When the
  panel closes and focus was inside it (or fell to the page), focus returns to the trigger if it is still in the
  document and enabled. So triggers must stay enabled while the panel is open, or the caller must move focus
  itself before disabling them.
- `useKey` is suspended while a modal dialog is open (`anyDialogOpen()`), unless called with
  `{ inDialog: true }`. This is the one place that makes "screen shortcuts are suspended" true for every screen,
  including the dispute screen's capture-phase Esc, which would otherwise run before the dialog's own handler.
- `shortcuts.ts` — `SHORTCUTS: Shortcut[]` with `{ keys, label, where }`, where `where` is `'Everywhere'` or a
  screen name, in display order; `helpGroups(sections, mac)` returns `{ where, items }[]`, with the
  `Everywhere` group first holding one entry per sidebar section (built from the live sidebar list, so
  Calibration's number is right for Laya and Jev) plus `?`. Area tasks add their keys by appending entries here.
- `components/Dialog.tsx` — `<Dialog title onClose>` renders (portalled to `body`) a backdrop and a panel with
  `role="dialog"`, `aria-modal="true"` and `aria-labelledby` on its title. Render it only while open. On mount it
  remembers the focused element and focuses the first focusable control (or the panel); Tab/Shift+Tab wrap
  within it; Esc calls `onClose`; a click on the backdrop closes it; on unmount focus returns to the remembered
  element if it is still in the document. Its keydown handler stops propagation so no window listener sees keys
  typed in the dialog. `anyDialogOpen()` queries the DOM for an open modal.
- `components/ShortcutsHelp.tsx` — `<ShortcutsHelp sections onClose>`: a `Dialog` titled "Keyboard shortcuts"
  with one table per `helpGroups` group and a Close button.

### Focus on screen change

`App` keeps a ref to `<main>` and runs an effect when the route object changes (skipping the first render and
StrictMode's repeated effect, by comparing with the last route seen). Child effects and `autoFocus` run before
the parent's effect, so if focus is already inside `<main>` the screen chose it and it is left alone. Otherwise
focus goes to `main h1` (given `tabIndex=-1`), or to `<main tabIndex=-1>` when the screen has no heading yet;
a MutationObserver then moves focus to the heading when it appears (the card page loads first), provided focus is
still on `<main>`. The watcher stops at the next route change, not in the effect cleanup, which StrictMode runs
between its two passes. Screens that set focus after loading (dispute reply) take it from the heading/main when
they are ready.
Alternative considered: each screen focusing its own heading — rejected, it is six copies of the same rule and
the area tasks would have to remember it.

### Shortcut listener

One `useKey` in `App`, active only after setup, reading `isTypingTarget(document.activeElement)` first. Sections
come from the same `items` array that renders the sidebar, so order and numbering can't drift. A section key
calls the same handler as the button's click, so mid-session behaviour is identical to a click.

### Focus ring baseline

A separate "Focus baseline" section in `styles.css` using zero-specificity `:where(...)` selectors, so every
existing ring and `outline: none` rule (segments, checkboxes, `button.btn`, the action row, the multiple-choice
list, the exam review heading) keeps winning. Sidebar and tab buttons get an inset ring (negative offset)
because `.nav` and `.tabs` scroll and would clip an outside ring. Headings and `<main>` focused by script show no
ring. Forced colours: rings use `Highlight`.

## Risks / Trade-offs

- [A screen that keeps a stale focused element in `<main>` across a route change keeps it] → only happens when
  the same screen component stays mounted (same section clicked again, card to card); acceptable.
- [Screens that render their heading after loading get `<main>` focused first] → the heading takes focus when it
  appears; if the screen never renders an h1, focus stays on `<main>` and the next Tab starts there.
- [`isTypingTarget` now counts selects and combobox elements in the action row] → arrows in a select no longer
  move along a result row, an improvement. The held-Enter block keeps blocking held Enter on a select (Enter
  types nothing there), so its behaviour there is unchanged; on checkboxes and radios a held Enter is now
  blocked too, which matches "a held key never activates".
- [Ctrl+digit could clash with an OS or Electron accelerator] → the app defines no menu accelerators for digits;
  Electron's default menu uses Ctrl+0 for zoom reset only.
