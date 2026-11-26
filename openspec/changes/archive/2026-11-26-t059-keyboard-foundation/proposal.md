# Proposal

## Why

The human wants the whole app to be usable with the keyboard alone. Today only the Write cards, Study, Exam and
dispute flows have keyboard rules: there is no way to switch section without Tab-walking the sidebar, no list of
the shortcuts that exist, focus stays on the sidebar button after a section change, there is no modal dialog
pattern, and sidebar and tab buttons show no focus ring. Six later area tasks (Library, card page, Study, Exam,
Write cards, Settings) need one shared foundation to build their keyboard work on.

## What Changes

- Section shortcuts: ⌘1…⌘N on macOS, Ctrl+1…Ctrl+N elsewhere, open the sidebar sections in sidebar order. They
  are ignored while a text field (input, textarea, select, contenteditable or combobox) has focus, and while a
  dialog is open. Mid study session or exam a shortcut behaves exactly like a sidebar click (no confirmation).
- `?` (outside text fields) opens a Keyboard shortcuts dialog listing every shortcut, grouped by screen, from one
  shortcut registry.
- The app's first modal dialog: labelled, focus moved inside on open, Tab/Shift+Tab kept inside, Esc closes and
  focus returns to where it was; screen shortcuts are suspended while it is open.
- After any section or screen change, focus moves to the new screen's heading, unless the screen puts focus on
  its own default control (Study Start session, Write cards Question, dispute reply box).
- The active sidebar item is marked as the current page, and each sidebar button's tooltip names its shortcut.
- A visible keyboard focus ring on every button, tab, link, summary and focusable element that had none (sidebar
  and tab buttons included), in light, dark and forced-colours modes, leaving the radio/checkbox ring shapes as
  they are.
- Shared helpers for later tasks: a typing-target test, the shortcut registry, the dialog component and an
  inline-panel focus hook (focus the first field on open, Esc closes, focus back to the trigger).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `keyboard-navigation`: ADDED requirements for section shortcuts, the shortcuts help dialog, focus on screen
  change, the current-section marker, modal dialogs and inline panels. Existing requirements are unchanged.
- `appearance`: ADDED requirement for a visible focus ring on every focusable control, in light, dark and
  forced colours, without changing the radio/checkbox ring shapes.

## Impact

- Renderer only: `App.tsx`, `keys.ts`, `components/keyboard.tsx`, new `shortcuts.ts`, `components/Dialog.tsx`,
  `components/ShortcutsHelp.tsx`, `styles.css`; tests beside them; one e2e step and screenshot
  (`shortcuts-help`).
- No IPC, main-process or data changes.

## Assumptions

- Only sidebar sections get number shortcuts (Library, Write cards, Study, Exam, Calibration when the marker is
  Laya, Settings); with Calibration hidden, Settings is the 5th. Digits are read from the physical key
  (`Digit1`…`Digit9`) as well as the character, so non-US layouts work.
- "Text field" for shortcut suppression means text-entry inputs (not checkboxes, radios, buttons or ranges),
  textareas, selects, contenteditable elements and anything with role=combobox. The held-Enter block and the
  result action row use the same test.
- While a modal dialog is open every screen-level key handler is suspended, so Esc in the dialog only closes it.
- The heading (or main area) that receives focus after a screen change shows no focus ring: it is a landmark for
  screen readers and the next Tab, not a control.
- There is no visible on-screen button for the help dialog in this task: each sidebar tooltip names its
  shortcut, and the dialog lists `?` itself. Later tasks may add a visible entry point.
