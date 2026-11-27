# Tasks

## 1. Engine follow-ups

- [x] 1.1 `pinnedLeech` and `leechHook(…, onChange)` in `domain/leech.ts`; StudyService pins each rating; AppContext wires the pinned reader and `onCardChanged` (verify: leech.test.ts — settings read once per rating, change callback on suspend and lift)
- [x] 1.2 `AppealService.confirm` returns the leech outcome (verify: leech.test.ts appeal crossing with and without auto-suspend)
- [x] 1.3 Direct `becameLeech` tests for a free-text marked submit and a selfRate Again crossing (verify: leech.test.ts)
- [x] 1.4 Repair context names the lapses (verify: repair prompt test)

## 2. Settings and Library

- [x] 2.1 `LeechSettings.tsx` panel in Setup Settings mode, with the shared save validation (verify: Setup.test.tsx — defaults, save threshold 5, out-of-range refused)
- [x] 2.2 Leech badge on Library rows and the "Leeches only" filter (verify: libraryFilter.test.ts, Library.test.tsx)

## 3. Card page and Study

- [x] 3.1 Card page leech notice with the shared Fix with assistant handler, and the card route's `repair` flag (verify: CardDetail.test.tsx)
- [x] 3.2 Study leech notice and Fix with assistant in the action row, appeal outcome and no retry (verify: Study.test.tsx — keyboard reach, fix navigation, suspended automatically)

- [x] 3.3 Study follow-ups: no Suspend (and no suspend request) on a leech-suspended result, `answering` guard for Bury and Suspend, errors cleared on the next card (verify: Study.test.tsx — leech-suspended rating with Bury and Undo in one session)

## 4. e2e

- [x] 4.1 Seed one leech card; Settings Tab walk includes the Leeches controls; leech checks and the settings-leeches, library-leech and card-leech screenshots, light and dark (verify: npm run e2e, screenshots read)
