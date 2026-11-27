# Design

## Context

T-077 added the engine: `study:stats` returns `toStudy` and `heldBack {new, review}`, `study:forecast` returns
`todayHeldBack`, and `study:due` takes `{ ignoreLimits }`. All three come from the same `todayQueue`, so the lobby's
figures agree with the session Start session builds. This change is renderer-only.

## Goals / Non-Goals

**Goals:** show limited vs due counts in the lobby, a keyboard-usable way past the limits, and today's held-back
cards in the forecast, without changing the forecast panel's size or the Study keyboard behaviour.

**Non-Goals:** per-deck held-back breakdowns (the engine reports totals), limit settings UI (T-078), Library or deck
picker counts (kept raw), suspend/bury counting (the engine's shared filter covers it).

## Decisions

- **Text helpers in `studyStats.ts`.** `heldBackText(heldBack)` ("470 new cards and 12 reviews") and
  `heldBackTotal`, plus `limitScopeText(...)` for which limit applies, are pure functions so the wording is unit
  tested once and shared by the lobby and forecast.
- **Which limits apply is derived from the selection**, not from per-deck engine data, and matches the engine's
  limit chain (a card's own deck and each ancestor up to the highest selected deck; all ancestors with nothing
  selected). One selected deck → its effective limits (override, else the Settings default from `config:get`), "a
  subdeck studied on its own uses its own", and, when it has subdecks, "shared with its subdecks; each subdeck's own
  limit also applies"; several → one sentence that holds for every multi-selection, "each selected deck has its own
  daily limit, which also covers its subdecks; each subdeck's own limit applies too"; none → "each deck has its own daily limit; a
  parent's also covers its subdecks". `config:get` is only fetched when something is held back (a small
  `HeldBackNote` component), and if it fails the figures are omitted rather than showing an error.
- **"Study them anyway" is a second, non-primary button right after Start session**, so Tab reaches it next. It
  calls the existing `start` action with `{ ignoreLimits: true }`; a `beyondLimits` state drives the session header
  badge. Start session keeps `autoFocus`, and the window Enter handler still calls `start.run()` with no options.
  Alternative considered: a link-style button inside the held-back line; rejected because it would sit before Start
  session in tab order.
- **Forecast today**: the raw count stays in the cell (fixed cell layout); the held-back figure goes into the cell's
  `aria-label` and `title`, and the today detail note leads with "N held back by daily limits", in the existing
  two-line, fixed-height note (full text in its tooltip), so the detail area height is unchanged.
- **e2e**: rather than changing the fixture (which would change the study session the flow relies on, and whose
  due cards are all being learned, so never limited), the run creates a stand-in import over IPC: a top-level
  "Imported" deck of 5 new multiple-choice cards with a new-card limit of 2. It checks the lobby line, the held-back
  line and today's forecast cell label, screenshots `study-lobby-limits`, starts "Study them anyway" with Tab and
  Enter, checks the badge and that every due card is queued, then deletes the deck before the existing flow goes on.

## Risks / Trade-offs

- [Held-back totals across several decks can't say which deck's limit held them] → the scope line says each deck
  has its own allowance; a per-deck breakdown can come later from the engine if wanted.
- [A deck's subdeck limits can also hold cards back when one deck is selected] → the line names the selected deck's
  limit and that it covers its subdecks; it doesn't claim to be the only limit.
