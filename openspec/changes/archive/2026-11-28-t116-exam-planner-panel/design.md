# Design

## Context

The exam-planner change added `decks:setExamDate`, `planner:plan` and `planner:apply`, and `Deck.exam_date`. `planner:plan` costs about 300 ms on a 50,000-card deck with a far exam, so the UI must not ask for it casually. The deck pane header (`DeckHeader` in `DeckPane.tsx`) already hosts one inline form at a time (`DeckForm`), opened from header buttons, with focus management from `useInlinePanel`/`InlineForm`. `decks:setExamDate` and `planner:apply` emit the decks-changed event, so the Library's deck list (and the header's limits line) refresh on their own.

## Goals / Non-Goals

**Goals:**
- A keyboard-first planner panel per deck in the existing form slot.
- One plan request per opening or per change made through the panel; stale replies dropped; busy state shown.
- A lobby countdown computed locally, without asking for a plan.

**Non-Goals:**
- No buffer field (default 2 days), no per-subdeck breakdown, no changes to IPC, scheduling or the planner maths.

## Decisions

- **Panel as a `DeckForm` (`'planner'`).** Reuses the slot, Esc handling and focus return. The Library already types its panel state as `DeckForm`, so it needs no edit. Being opened explicitly is what keeps plan requests rare. Alternative: always show the plan in the pane, which would cost a plan request on every deck change.
- **Explicit refresh, not an effect on props.** `ExamPlanner` keeps its own `examDate` state, seeded from the deck at mount and updated from each channel's reply, and calls `refresh()` on mount and after Set date / Clear / apply. A `closed` ref, set when the panel unmounts (and reset on mount, for StrictMode's double mount), makes a refresh after closing do nothing. A request counter (`useRef`) tags each request; only the latest one's reply or error is used. Deck prop changes from the decks-changed reload don't refetch.
- **Text helpers exported from `ExamPlanner.tsx`** (`planHeadline`, `planFigures`, `examCountdownFor`, `offeredLimit`, `OPTIMISM_NOTE`), so the lobby uses the same wording and tests can check it without rendering.
- **Focus.** Set date: focus stays (usually in the date field after Enter). Clear: the date field. Apply: the status message via `landOn` (the button is removed once the limit meets the plan, as it is offered only while behind). The status element is `role="status"` (polite).
- **Date entry.** A native `<input type="date">`: Chromium lets the user type each part and move with the arrow keys; the form submits on Enter. The value is only sent on submit.

## Risks / Trade-offs

- The native date field's part order follows the locale; the e2e walkthrough reads the order from `Intl.DateTimeFormat` in the renderer to type it.
- The lobby countdown uses the renderer's current day; it is not refreshed at midnight while the lobby stays open (as other lobby figures).
