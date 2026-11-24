# Tasks

## 1. Seeder

- [x] 1.1 Add `Repo.topLevelDeckNamed(name)`; verified by the seeder tests for the existing-deck case
- [x] 1.2 Implement `TemplateSeeder` in `src/main/templates/seed.ts` (one transaction: decks, ready cards, v1 check set with markability passed, seeded bank, FSRS state, `seeded_templates` record; skip-and-record on existing top-level deck; no-op when already recorded); verified by `src/main/templates/seed.test.ts`
- [x] 1.3 Tests for fresh install, delete-then-restart, existing deck, unreadable template, and a seeded card auto-marked through `StudyService` with a fake Jev marker and no calibration; verified by `npm test`

## 2. Wiring and packaging

- [x] 2.1 Run the seeder from `AppContext.start()` with a `templatesFile` option, errors logged not thrown; verified by `npm run typecheck`
- [x] 2.2 Resolve the template path in `src/main/index.ts` for dev and packaged builds and add `resources/templates` to `extraResources` in `package.json`; verified by `npm run typecheck` and inspection of `package.json`
