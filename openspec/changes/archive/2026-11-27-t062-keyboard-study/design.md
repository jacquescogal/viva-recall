# Design

## Context

See proposal.md for why. The forecast calendar (`components/StudyStats.tsx`) already has a roving tab stop with a
`pendingFocus` effect, because arrowing across a month boundary re-renders the grid after the month loads. The
history heatmap renders all six months at once, so every day it can move to is already in the DOM.

`DeckPicker` is shared by Study, Exam, Write cards, Import, notes drafts, the card page (Move, Duplicate) and the
Library's bulk move. T-061 (card page) and T-060 (Library) wrap it: a capture-phase handler that refocuses
`.picker-button` when Enter/Esc in the list drops focus to the page, and their own copy of the panel's trigger
because an auto-opened list focuses its search box in a child effect, before the parent's `useInlinePanel` effect
records `document.activeElement` as the trigger.

## Goals / Non-Goals

**Goals:** heatmap roving focus with a visible detail line; a picker that returns focus to its button and never
traps Tab; summary focus return; no regressions in the existing Study key flows or the wrappers' tests.

**Non-Goals:** the keyboard-only walkthrough (T-066); restructuring the picker's markup (the chips' × inside the
button stays); making the forecast day detail's deck names focusable.

## Decisions

- **Heatmap: roving tabindex on the existing `role="img"` cells.** The focused date lives in state
  (`focusDate`, default today); once loaded, the cell with that date gets `tabIndex=0`, all others `-1` (while loading
  cells are inert). ← / → step ±7 days and ↑ / ↓ ±1, matching the column-per-week layout. Keys compute the next
  date with `addDays` clamped to [first shown day, today] and focus `[data-date=…]` directly (no pending-focus
  effect needed: every cell is rendered). `onFocus` and `onClick` set the date shown in a one-line detail
  (`.heat-detail`, fixed height, `&nbsp;` when empty). Alternative: buttons like the forecast — rejected because a
  heatmap day has no action and the existing tests/e2e rely on `role="img"`.
- **Picker focus return in the picker itself.** A `closeList()` helper closes the list and, if focus is inside the
  picker, focuses the button synchronously, before the search box unmounts. Used for Esc, single-mode choose,
  Top level, create. The wrappers then find focus already on `.picker-button` (or, on the card page's Move panel,
  close the panel first in capture phase; focus then falls to the page and their own restore runs as before).
- **Tab.** `keydown` Tab in the list is handled by the picker (`preventDefault` + `stopPropagation`, so an
  enclosing dialog's Tab wrap doesn't move focus again): it steps through the list's own focusable controls (search
  box, then the enabled footer buttons), and past the last one closes the list and focuses the next visible
  focusable control after the picker in document order (within the enclosing modal dialog, wrapping to its first
  control at the end), or the button for Shift+Tab from the search box. Visibility uses `checkVisibility` where
  available and a computed-style walk otherwise (jsdom). Clear refocuses the search box, as it disables itself. A
  `blur` handler on the picker root closes the list when focus moves to a known element outside it (null
  `relatedTarget`, e.g. window blur or unmount, is ignored).
- **Space / Home / End only while "in the list".** A `listKeys` flag turns on with ↑/↓/Home/End and off whenever
  the search text changes; while it's off and the search has text, Space/Home/End go to the input.
- **Auto-open ordering.** When the picker mounts with `autoOpen`, its search box is focused in a microtask, so
  the enclosing `useInlinePanel` (a parent effect in the same flush) records the real trigger first and then
  focuses the search box itself (its first field).
- **Summary focus return.** A module-level `{ session, index }` in `StudySummary.tsx`, set when a missed link is
  activated and consumed on the next mount for the same session object (the record is kept in App state while the
  card page is open). A different session or a fresh summary leaves Back's `autoFocus`. Alternative: a route
  field (`{ name: 'study', focusMissed }`) — rejected to avoid touching `App.tsx`'s `Route` type, which T-060 also
  changes.
- **Forecast month buttons.** The loading branch keeps Previous/Next month enabled once a month is known (they
  reuse the same DOM nodes, so focus survives the load), with Previous disabled from the last known today's
  month. Pressing Previous into the current month moves focus to Next month first. A pending "ahead" focus whose
  day has no Study ahead button falls back to the day.

## Risks / Trade-offs

- [Heatmap ← / → move a week while the forecast's move a day] → each follows its own layout (heatmap columns are
  weeks, forecast rows are weeks), so the focus always moves the way the arrow points.
- [Microtask focus for autoOpen] → only on the initial auto-opened mount; click-opened lists still focus the
  search box synchronously.
