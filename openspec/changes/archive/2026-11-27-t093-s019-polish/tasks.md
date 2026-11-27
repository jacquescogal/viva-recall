# Tasks

## 1. Save settings refusal

- [x] 1.1 Refuse an invalid field in Save settings with a flushed status clear, no throw (`Setup.tsx`)
- [x] 1.2 Tests: repeated refusal re-announced, shown once, nothing saved; a failed save shows one error notice

## 2. Sync-only leech pin

- [x] 2.1 Type `pin` and `withPinned` with `SyncOnly<T>` and document that the pin lasts only for synchronous work
- [x] 2.2 `@ts-expect-error` type tests for an async and a promise-returning callback; a sync callback still pins

## 3. Card page repair reset

- [x] 3.1 Reset `pendingRepair` from the new route's `openRepair` when the card id changes (`CardDetail.tsx`)
- [x] 3.2 Tests: a stale request does not open repair on the next card; a fresh request on the next card does
