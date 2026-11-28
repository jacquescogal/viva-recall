# Tasks

## 1. Exam date storage

- [x] 1.1 Add migration 25 `deck_exam_date` (`decks.exam_date TEXT`), `Deck.exam_date` and `Repo.setDeckExamDate` with calendar-date checks; verify with repo tests for set, clear, invalid dates and an older database migrating with no dates

## 2. Pure planner

- [x] 2.1 Add the `ExamPlan` type and `planExam()` in `src/main/domain/planner.ts` (days left, status, start days, needed/suggested rate, meets current limit, projection of reviews, recall on exam day); verify with `planner.test.ts` covering every exam-planner scenario, including UTC−05:00 late evening and UTC+08:00 just after midnight, started-today counting, the buffer edge, the 9999 cap and determinism
- [x] 2.2 Project grouped cards (new cards per start day and retention, identical learning states) and step Review-state Good ratings on plain numbers with the scheduler's formulas; verify with a test equating it with the per-card projection on 3,000 mixed cards and a 50,000-card, 365-day performance test (under 500 ms)

## 3. Service and IPC

- [x] 3.1 Add `PlannerService` (gathers the deck's study cards, retentions, current limit and today's started new cards; `setExamDate`, `plan`, `apply` via `setDeckLimits`) and wire it into `AppContext`; verify with `services/planner.test.ts`: subdecks included, suspended and archived excluded, apply sets `new_per_day` and the study queue admits that many, apply refused without a suggestion, planning changes no schedule
- [x] 3.2 Add `decks:setExamDate`, `planner:plan` and `planner:apply` channels with zod schemas and handlers; verify with schema and handler tests in `src/main/ipc.test.ts`

## 4. Checks

- [x] 4.1 Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t115-exam-planner --strict`, all passing
