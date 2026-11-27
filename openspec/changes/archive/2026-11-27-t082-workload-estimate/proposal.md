## Why

Settings and a deck's Study options let the user pick a desired retention and explain the trade-off in words (higher
means remembering more but reviewing more), but give no sense of how many reviews a day a choice costs. A rough
figure next to the field makes the trade-off concrete before the user commits to it.

## What Changes

- A workload estimate for a deck selection at a few desired retentions: for each ready, unsuspended card in the
  Review state, one review every "interval at that retention for the card's stability" days (at least one day), summed
  over the cards, plus the new cards a day the daily new-card limits would let in. Reached through a new
  `study:workload` channel taking the deck ids (empty = every active deck) and 1–7 retentions from 0.70 to 0.97.
- Settings' Scheduling section shows a line under Desired retention, for every active deck: "About 42 reviews/day at
  90% · 30 at 85% · 70 at 95% (rough estimate)", at the typed retention and 5 points either side (kept in range). It
  is the retention field's description (read with the field), follows the typed value, and is fetched again after
  Save settings. With no cards in the Review state it says 0 reviews/day and that there isn't enough review history
  yet.
- A deck's Study options form shows the same line for that deck (with its subdecks) under the Desired retention row,
  at the retention the form would save (the custom value, else the inherited one), as that row's description.
- Carry-overs from the scheduling settings review:
  - a scheduler test that 1–2 day intervals are never fuzzed, across several review times;
  - one helper for "a deck's override, else the global setting", used by both the scheduler and the
    inherited-retention channel;
  - the Scheduling settings requirement says *existing* due dates stay unchanged;
  - a comment that the Study options save (limits, then retention) is not atomic but safe to repeat;
  - a refused Test connections clears its status first, so a repeat is announced again, and shows only the status
    (no extra "Settings not saved" error box).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: new requirements for the workload estimate and where it is shown.
- `review-scheduling`: the Scheduling settings requirement says existing due dates stay unchanged.

## Impact

- Main: `src/main/domain/stats.ts` (pure estimate), `src/main/services/studyStats.ts` (`workload`),
  `src/main/domain/scheduler.ts` (`effectiveRetention`), `src/main/ipc.ts`, `src/main/context.ts` (passes the scheduling
  settings to the stats service).
- Shared: `src/shared/ipc.ts` (`study:workload`), `src/shared/types.ts` (`WorkloadEstimate`).
- Renderer: `SchedulingSettings.tsx`, `DeckPane.tsx` (Study options), `Setup.tsx` (refresh after save; Test connections
  status), a small shared estimate line component, tests and e2e screenshots.

## Assumptions

- The estimate applies the given retention to every card in the selection, including cards in decks that have their
  own override: it answers "what if these cards were at this retention", which is what the field is choosing.
- Intervals for the estimate come from the scheduler library's own interval function at that retention, with fuzz off
  and the global maximum interval, rounded to whole days and at least one day.
- New cards a day are the new cards the daily new-card limits would admit today with nothing yet studied (each deck's
  allowance, a parent capping its subdecks), so a deck with fewer new cards waiting than its limit adds only those.
  Their first-days learning reviews are not counted; the line says the figure is rough.
- The comparison points are the chosen retention and 5 points either side, clamped to 70–97% and with duplicates
  dropped (at 97% only 92% is shown besides it).
- In the deck form, saving closes the form, so "refreshed after saving" means the next time the form opens it asks
  again; in Settings the line is fetched again after each successful save.
