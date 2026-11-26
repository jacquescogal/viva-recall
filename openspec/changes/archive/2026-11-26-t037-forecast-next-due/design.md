# Design

## Context

`ForecastCalendar` (`src/renderer/src/components/StudyStats.tsx`) fetches `study:forecast` for one month at a time and renders `visibleWeeks(month, today)`, which drops weeks wholly before today. A month therefore renders 1–6 rows. When `month` changes, `useAsync` keeps the old data but the component returns a bare "Loading…" panel until the result's `month` matches. `StudyStatsService.forecast` buckets `readySchedules(studyDecks(selected))` by local date; `studyDecks` is what applies deck states.

## Goals / Non-Goals

**Goals:** constant calendar height across months and while loading; a one-press jump to the next due date that respects deck states; keyboard access.

**Non-Goals:** a card-count session; changing how days are bucketed; showing past weeks.

## Decisions

- **`nextDue` on the forecast result, not a new channel.** `forecast()` already builds the buckets for the right decks and tz, so it adds `nextDue = min(date in buckets where date > after)`, with `after = today` when `month <= monthOf(today)`, else the month's last day. One round trip per month, no new IPC surface, and deck states are respected by construction. The `study:forecast` argument schema is unchanged.
- **Pad to 6 rows in a pure helper.** `paddedWeeks(month, today)` = `visibleWeeks` plus all-null rows up to 6, unit-tested. Blank cells keep the grid cell size via a `cal-blank` class with the day's min-height, so every row is the same height.
- **Loading skeleton.** While `!f || f.month !== month`, render the same `Panel` with the same header (month label from `month` when known; navigation disabled) and a grid of 6 blank rows with `aria-busy`. The grid markup is shared with the loaded state so the footprint matches.
- **Jump target.** A `jumpTo` state holds the date reached by the jump. Pressing the button sets `month`, `selected`, `focusDate`, `jumpTo` and requests focus (the existing `pendingFocus` effect focuses it once rendered). Activating the day equal to `jumpTo` calls `onStudyAhead(date)`; selecting another day or an arrow move clears `jumpTo`. The button's label is "Next due →" with `aria-label` "Next due: <day>", or disabled with "Nothing due after <month>".
- The button needs the current month's `nextDue`, so it is disabled while loading.

## Risks / Trade-offs

- From the current month, `nextDue` is after today, so it can land inside the current month and repeated presses stay there. This follows the task's wording; from the jumped-to month, the next press moves on.
- Activating a jumped-to day starts a session where a normal click only selects; the day's accessible label says so ("press to study ahead") to avoid surprise.
