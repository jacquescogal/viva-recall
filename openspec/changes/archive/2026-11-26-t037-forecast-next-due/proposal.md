# Proposal

## Why

User testing (R-017) found two problems with the Study screen's forecast calendar. Its height changes from month to month, because a month spans 4, 5 or 6 week rows (and past weeks of the current month are hidden), and the whole panel collapses to "Loading…" while a month loads, so the page jumps. And when the next due cards are months away, the user has to click "next month" again and again to find them before they can study ahead.

## What Changes

- The forecast calendar always lays out 6 week rows, padding with blank cells, so its height is the same for every month. While a month loads, the panel keeps the same header and a blank 6-row grid instead of collapsing to "Loading…".
- The forecast result gains `nextDue`: the first local date after the viewed month (after today when viewing the current month) on which `ready` cards are due, from the same deck selection and deck states as the rest of the forecast, or `null`.
- The calendar gets a "Next due →" button. It jumps to the month holding `nextDue`, selects that day and moves focus to it; choosing that day once more (click, Enter or Space) starts a study-ahead session to it. With nothing due later, the button is disabled and says so.
- No card-count session is added (the user chose the date jump instead).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: new requirements for a fixed 6-row calendar layout (including while loading), jumping to the next due date, and computing that date under the same deck states as the forecast. The existing "Forecast calendar" requirement is unchanged (past weeks stay hidden; blank rows pad the rest).

## Impact

- `src/main/services/studyStats.ts`: `forecast()` computes `nextDue`.
- `src/shared/types.ts`: `Forecast.nextDue`.
- `src/renderer/src/components/StudyStats.tsx`: fixed rows, loading skeleton, "Next due →" control.
- `src/renderer/src/studyStats.ts`: a helper that pads weeks to 6 rows.
- `src/renderer/src/styles.css`: forecast block only.
- The `study:forecast` IPC channel's arguments are unchanged; only its result grows a field.

## Assumptions

- "Fixed height" keeps the existing rule that wholly past weeks of the current month are hidden; the remaining weeks are followed by blank rows up to 6. This keeps the "Late in the month" behaviour and the height constant.
- "After the current view": for a future month, the next due date is the first one after that month's last day; for the current month, the first one after today. So pressing the button again from the current month can land on the same date; from the month it jumped to, it moves on to the next month with cards due.
- After a jump, the target day is selected (so its detail with the study-ahead count shows) and focused; activating that same day again starts the study-ahead session directly. Any other day selection or arrow move clears this, so ordinary day clicks keep their select-only behaviour.
- The button is disabled (not hidden) when nothing is due later, with the accessible label and tooltip "Nothing due after <month>" so it is clear why, and the header layout doesn't shift.
