# Tasks

## 1. Shared state helpers

- [x] 1.1 `isSuspended` / `isBuried(c, now)` and the `suspendedOnly` filter in `libraryFilter.ts`, `filtersKey`, `searching`, `clearSearch`; unit tests in `libraryFilter.test.ts`, `librarySelection.test.ts`, `deckPane.test.ts`
- [x] 1.2 `SuspensionBadge` component (page and row variants) and a styles section

## 2. Card page

- [x] 2.1 Suspend/Unsuspend and Bury until tomorrow/Unbury buttons, header badge, announcement; `CardDetail.test.tsx` covers calls, labels, badges and focus

## 3. Library

- [x] 3.1 Row badges, "Suspended only" checkbox, bulk Suspend/Unsuspend/Bury with flash and focus on it; `Library.test.tsx` covers the calls, flash, focus, error keeps selection, and filter persistence

## 4. e2e

- [x] 4.1 Card page and Library screenshots with a suspended card (light and dark) in `EXPECTED_SHOTS`; keyboard walkthrough selects a row with Space and bulk suspends and unsuspends it; `npm run e2e` passes and the shots are checked
