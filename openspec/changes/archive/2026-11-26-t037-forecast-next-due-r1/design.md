# Design

## Context

Follow-up to `t037-forecast-next-due` (archived 2026-11-26). This corrects the record of that change. In it, the jump set a `jumpTo` day, and activating that day again called `onStudyAhead`. The archived artifacts describe that behaviour; this change replaces it. The archived proposal said the disabled button's accessible label was "Nothing due after <month>". As implemented, and still now, the disabled button **reads "Nothing due later"** and its **tooltip is "Nothing is due after <month>"** ("… after today" for the current month).

## Goals / Non-Goals

**Goals:** make the study-ahead step after a jump a visible button; a constant header width; a constant Forecast panel height.

**Non-Goals:** server or IPC changes; changing what the detail shows.

## Decisions

- **Focus the Study ahead button.** `jumpTo` is removed. `pendingFocus` now records a target, `'day'` (arrow keys) or `'ahead'` (Next due). The focus effect focuses either the day button or the Study ahead button (through a ref) once it has rendered. The day click handler only selects.
- **Stable button width.** Both labels are rendered in one `inline-grid` cell. The inactive one is `visibility: hidden` and `aria-hidden`, so the button is always as wide as the longer label in any font, and its accessible name is the visible label. The loading skeleton uses the same button and label component.
- **Fixed detail area.** A `DayDetail` component always renders three lines: the head (date and count), the decks (one line, ellipsis), and the action line (3.2em high, which fits a `.btn` and two lines of small text). The notes are clamped to two lines with the full text as a `title`. Every state uses the same structure, so the height doesn't depend on content. With nothing selected, and in the loading skeleton, all three lines hold a non-breaking space and the area is `aria-hidden`. That keeps the same height with no visible or announced text; there is no placeholder hint.

## Risks / Trade-offs

- Long deck lists and notes are cut off visually; the tooltip holds the full text. Accepted in exchange for a panel that never resizes.
- jsdom can't measure layout, so the component tests check the structure (the same three lines in every state, both labels always present) rather than pixel heights.
