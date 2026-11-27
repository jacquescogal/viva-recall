# Proposal

## Why

The daily limits (R-029) now hold cards back from the study queue, but the Study screen still shows only the raw
due count and its time estimate. After an import of 500 new cards the lobby would say "500 due · ~6 h" while Start
session queues 30, and there is no way to study the rest today on purpose. The user needs to see what today's
session holds, what the limits keep back and why, and to be able to go past the limits deliberately.

## What Changes

- Study lobby: the deck line reads "{toStudy} to study today · {due} due", and the time estimate is for the cards to
  study today. When the limits hold cards back, a line says how many new cards and reviews are held back by daily
  limits and which limit applies (the selected deck's own limit with its figures, each deck's own limit, or a subdeck
  studied alone using its own limit).
- A "Study them anyway" button, after Start session, starts a session of every due card with limits ignored
  (`study:due` with `{ ignoreLimits: true }`); the session header shows a "Beyond daily limits" badge. Start session
  keeps its default focus and Enter-to-start behaviour; the new button is reached with Tab.
- Forecast: today's day detail says how many cards are held back by daily limits, and today's cell names them in
  its accessible label and tooltip. Other days keep raw due counts, because limits apply day by day. The panel keeps
  its fixed size.
- Library and deck picker due counts stay raw due counts, a deliberate choice written into the spec.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `daily-limits`: adds how the Study lobby shows limited and due counts, the "Study them anyway" session, and that
  other due counts stay raw.
- `study-stats`: **Time estimate** uses the cards to study today; **Forecast calendar** says the counts are raw due
  counts with limits applied day by day; **Calendar day detail** shows today's held-back cards.

## Impact

- `src/renderer/src/screens/Study.tsx` (lobby and session header only), `src/renderer/src/components/StudyStats.tsx`
  (ForecastCalendar today cell and detail), `src/renderer/src/studyStats.ts` (held-back text helpers).
- Tests: `Study.test.tsx`, `StudyStats.test.tsx`, `studyStats.test.ts`; e2e `e2e/run.mjs` adds a
  `study-lobby-limits` screenshot and a Tab-and-Enter "Study them anyway" step.
- No main-process, IPC or data changes: the engine (T-077) already reports `toStudy`, `heldBack` and
  `todayHeldBack` from the same queue the session uses.

## Assumptions

- **Which limit to name.** The held-back counts are totals for the selection, without a per-deck breakdown, so the
  lobby describes the limits by selection, matching the queue (a card is limited by its own deck and each deck above
  it up to the highest selected deck; with nothing selected, every deck above it). One deck: its own limit and its
  figures (its override, else the Settings default); a subdeck studied on its own uses its own; with subdecks, the
  limit is shared with them and each subdeck's own limit also applies. Several decks: each has its own, and a selected
  parent's also covers its selected subdecks. All decks: each deck has its own, a parent's also covering its subdecks.
- **Badge wording.** The acceptance criterion's "Beyond daily limits" is used (the description's "Studying ahead"
  is the existing study-ahead badge, which stays as it is).
- **"Study them anyway" queues every due card**, the same set as an unlimited queue, so its count is the raw due
  count. It is offered only when something is held back.
- **The estimate covers the cards to study today** and is hidden when nothing is left to study today, even if
  cards are due.
- The lobby line always reads "{toStudy} to study today · {due} due", also when nothing is held back, so the wording
  does not change as limits come into play.
- The forecast's today cell keeps showing the raw count (its size is fixed); the held-back figure is in its
  accessible label, its tooltip and the day detail.
