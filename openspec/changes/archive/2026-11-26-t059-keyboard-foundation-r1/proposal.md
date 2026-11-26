# Proposal

## Why

Review of t059-keyboard-foundation found that the heading or main area that takes focus after a screen change
stayed focusable for good. After a screen that loads before showing its heading (the card page), a later click on
plain text inside the screen focused the main area instead of nothing, so every key that acts "while nothing in
particular has focus" stopped working: number keys and Enter on multiple-choice cards in Study and Exam, Enter to
start or leave Study and Exam, Enter on the Write cards session review and the exam marking screen. A later
section shortcut also left focus on the main area. The review also asked for cheap groundwork fixes before six
area tasks build on this, and a visible way to find the `?` help.

## What Changes

- The heading or main area focused after a screen change is only a landing spot: it is focusable while it holds
  focus and stops being focusable once focus moves on, so clicking plain text afterwards leaves nothing focused.
- Keys that act "while nothing in particular has focus" also act while that landing spot has focus, so Enter
  works right after navigating.
- A section change from a landed main area moves focus to the new screen's heading.
- A "Shortcuts ?" button at the bottom of the sidebar opens the Keyboard shortcuts dialog.
- Groundwork (no spec change): the shortcut registry becomes one block per screen (append-only, no shared
  lines, empty blocks for Library, Card page and Settings, any `where` string); `useInlinePanel` retries focusing
  when the panel's content renders after it opens; the held-Enter block's documentation and tests cover
  checkboxes and radios.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `keyboard-navigation`: ADDED "Landing focus counts as nothing in particular" and "Shortcuts button in the
  sidebar". Existing requirements are unchanged.

## Impact

Renderer only: `App.tsx`, `components/keyboard.tsx`, `shortcuts.ts`, `styles.css` and their tests.

## Assumptions

- A focused element whose window loses focus (switching apps) stays a landing spot until focus really moves, so
  coming back to the app keeps the same behaviour.
- The sidebar button reads "Shortcuts" with a `?` key hint, sits at the bottom of the sidebar, and is not a
  numbered section.
