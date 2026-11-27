## Context

The scheduler builds one FSRS instance per parameter set (`fsrsFor`). ts-fsrs 4.7.1 exposes
`FSRS.next_interval(stability, elapsed_days)`: the interval at the instance's `request_retention`, rounded, at least
1 day and at most `maximum_interval`, fuzzed only when the instance has fuzz on (checked: at stability 10 it gives 16,
10 and 5 days at 0.85, 0.90 and 0.95). `readySchedules` already returns the ready, unsuspended cards with their FSRS
state and deck, and `admit` (daily limits) decides how many new cards a day each deck lets in.

## Goals / Non-Goals

**Goals:** a cheap, synchronous estimate from stored card states; one line component shared by Settings and Study
options; the T-081 carry-overs.

**Non-Goals:** simulating future reviews, lapses or learning steps; per-deck breakdowns; caching.

## Decisions

- **Interval function.** Use `fsrsFor({ desiredRetention: r, maximumInterval: global, enableFuzz: false })
  .next_interval(stability, 0)` rather than re-deriving the formula from `DECAY`/`FACTOR`, so the estimate always
  matches what the scheduler would set (minus fuzz, which averages out). Daily rate = 1 / max(1, interval).
- **Pure core.** `workloadEstimate(states, newPerDay, retentions, intervalAt)` in `domain/stats.ts` takes the
  interval function as a parameter, so the domain test can hand-compute values; the service passes the real one.
  It returns `{ reviewCards, newPerDay, points: [{ retention, reviewsPerDay }] }` where `reviewsPerDay` includes the
  new cards; the renderer rounds.
- **New cards.** Run `admit` over the selection's New-state cards with nothing done today and `roots` as the queue
  does; the admitted count is the new cards a day at the limits. Reusing `admit` keeps per-deck allowances and parent
  caps identical to the study queue.
- **Comparison points.** The renderer asks for [r, r − 0.05, r + 0.05] clamped to 0.70–0.97, rounded to hundredths and
  deduplicated, and renders "About N reviews/day at R% · N at R% … (rough estimate)", first point first. Figures from
  10 are whole numbers; from 1 to 10 they keep one decimal, below 1 two significant figures (and "under 0.01"), so a small collection still shows the
  difference between retentions instead of the same rounded number three times.
- **Description wiring.** `NumberField` and `Segmented` gain an optional `describedBy` id (`NumberField` joins it after
  its error id in `aria-describedby`); `OptionRow` in DeckPane passes it to its Custom field and its radio group. The line is a plain
  `<p id>` (not a live region: it changes as the user types, and the field's description is read on focus).
- **Refresh.** `SchedulingSettings` takes a `refreshKey` prop that Setup bumps after a successful save; the estimate
  `useAsync` depends on it and on the valid typed retention. Study options closes on save, so it fetches when opened.
- **`effectiveRetention(override, global)`** in `domain/scheduler.ts` is the single `override ?? global` fallback;
  `cardParams` and `decks:inheritedRetention` both call it.
- **Refused Test connections.** Clear the status with `flushSync` so the region really empties before the refusal
  text is set (a same-tick clear and set would be batched into no change), and return without throwing so no
  `ErrorNotice` duplicates the status.

## Risks / Trade-offs

- [The estimate ignores learning reviews and lapses, so real workload runs higher, mostly early on] → the line says
  "rough estimate"; the spec only promises the steady-state formula.
- [Cards with a deck override are counted at the hypothetical retention] → recorded as an assumption in the proposal;
  the estimate answers "what if these cards were at R".
- [Fetching on every keystroke] → the call is local and synchronous over stored states; only valid values trigger it.
