## 1. Estimate in the main process

- [x] 1.1 `effectiveRetention` helper in `domain/scheduler.ts`, used by `cardParams` and `decks:inheritedRetention`; scheduler test "Short intervals are not fuzzed" (fuzz on, 1–2 day intervals exact across several review times) — `npm test` passes
- [x] 1.2 Pure `workloadEstimate` in `domain/stats.ts` with a domain test: hand-computed values at 0.85/0.90/0.95, strictly increasing; 0 with no Review-state cards — `npm test`
- [x] 1.3 `StudyStatsService.workload(selected, retentions)` (Review-state ready unsuspended cards; new cards admitted by the daily limits), `study:workload` IPC with 1–7 retentions 0.70–0.97, `WorkloadEstimate` type, context wiring; service tests for suspended cards, new-card limit and IPC refusal — `npm test`

## 2. Renderer

- [x] 2.1 Estimate line component (format, "rough estimate", not-enough-history text) and `NumberField` `describedBy`; Settings Scheduling shows it under Desired retention as the field's description, follows the typed value and refreshes after Save settings — Setup tests
- [x] 2.2 Study options shows the deck's estimate under Desired retention as the row's description; comment on the non-atomic but idempotent save — DeckPane tests
- [x] 2.3 Refused Test connections clears the status first and shows only the status — Setup test

## 3. Specs and checks

- [x] 3.1 review-scheduling: "existing due dates SHALL stay unchanged"; `openspec validate t082-workload-estimate --strict` and `openspec validate --specs --strict` pass
- [x] 3.2 e2e screenshots of Settings Scheduling and deck retention show the estimate (light and dark, read); `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass
