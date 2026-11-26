# Proposal

## Why

Review of `t037-forecast-next-due` (archived) found three things that work against the user's "consistent height" ask and against discoverability:

- After "Next due →", the study-ahead session started by activating the focused day a second time. That hidden mode wasn't visible anywhere, and it made one day behave unlike every other.
- The header button changed width between "Next due →" and "Nothing due later", and on load, so the header controls moved.
- The selected-day detail below the calendar only appeared once a day was selected and its height varied, so the Forecast panel as a whole still changed size.

## What Changes

- "Next due →" jumps to the month, selects the day, and moves keyboard focus to the visible "Study ahead …" button in the day detail. Enter or a click there starts the session. Choosing the selected day again does nothing special.
- The "Next due →" button keeps the same width in every state (enabled, disabled, loading), and the loading header is laid out the same as the loaded one.
- The day detail area is always shown and always the same height. With nothing selected it is blank, with no helper text, but keeps its space. Long text is cut to its line (decks) or two lines (notes), with the full text in a tooltip.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: "Jump to next due date" now focuses the Study ahead button instead of the day; a new "Constant forecast panel size" requirement covers the header and the day detail area.

## Impact

- `src/renderer/src/components/StudyStats.tsx`, `src/renderer/src/components/StudyStats.test.tsx`, and the forecast block of `src/renderer/src/styles.css`. No server or IPC change.

## Assumptions

- With nothing selected, the detail area is visually empty: three blank lines (non-breaking spaces), hidden from assistive tech, keep its height. No placeholder text is shown, in line with the user removing helper subtext across the app.
- To give the detail area a fixed size, the deck list is cut to one line and the explanatory note to two lines, with the full text in each element's tooltip. That is enough for the largest state (a future day with decks and a Study ahead button).
