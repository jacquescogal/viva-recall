# Tasks

## 1. Data

- [x] 1.1 Migration 12 `card_fixing`, `Card.fixing`/`fixing_since`, `Repo.setFixing`/`listFixing`/`expireFixing`, and `setCardStatus` clearing the marker on result statuses (verify: repo tests)

## 2. Main process

- [x] 2.1 `RepairService.apply` sets the marker with the apply; retest failures end as "Fix didn't finish" (verify: repair service tests)
- [x] 2.2 `GenerationQueue.run` ends a failed fix as needs attention "Fix didn't finish: …" (verify: generation/repair tests)
- [x] 2.3 Expiry timer and startup sweep in `RepairService`, wired in `AppContext` with `onCardChanged` (verify: fake-timer tests for timeout, startup sweep and a recent marker)

## 3. Renderer

- [x] 3.1 `StatusBadge` "Fixing…"/"Regenerating…", `flagged()` and the nav count exclude fixing cards, CardDetail hides the notice (verify: component tests for the tag, banner count, filter, live update and queued cards)
- [x] 3.2 Write cards screen groups fixing cards with the in-progress cards, tagged, not under Needs attention/Failed (verify: Author component test)

## 4. Verify

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass; `openspec validate t055-fixing-tag --strict` passes
