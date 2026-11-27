# Tasks

## 1. Data model

- [x] 1.1 Add migration 15 `card_suspend_bury` (between 14 and 16) and `suspended` / `buried_until` on `Card` and the renderer fixtures
- [x] 1.2 Repo: shared `STUDYABLE` / `EFFECTIVE_DUE` / `DUE_BY` fragments used by `dueCards`, `dueCardStates`, `deckStats` and `readySchedules`; `examCandidates` skips suspended cards
- [x] 1.3 Repo: `setSuspended(ids, reason | null)` and `setBuried(ids, untilIso | null)`, refusing unknown ids

## 2. Services and IPC

- [x] 2.1 `CardService.suspend`, `bury` (until the next local day) and `unbury`
- [x] 2.2 `StudyService` refuses rating suspended cards (submit, manual, self rating, Easy upgrade)
- [x] 2.3 IPC channels `cards:suspend`, `cards:bury`, `cards:unbury`

## 3. Tests

- [x] 3.1 Repo/stats tests: the due queries agree; suspended and buried cards in queue, deck counts, stats, held-back counts, study ahead, forecast and exams; migration
- [x] 3.2 Service tests: suspend/unsuspend keeps the schedule, bury at 15:00 local, refused ratings, unknown ids

## 4. Review follow-ups

- [x] 4.1 Maturity reads its own query that keeps suspended cards (`Repo.maturitySchedules`), with a study-stats delta and a test; appeals and undo still correct a suspended card's history (spec exception and test); migration 15 applies after 16 (test); burial end and daylight saving documented
