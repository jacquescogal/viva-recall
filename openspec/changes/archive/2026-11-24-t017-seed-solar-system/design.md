# Design

## Context

`src/main/templates/template.ts` loads and validates the bundled template and flattens its cards with root-first deck paths. Generated cards get their check set via `GenerationQueue.run` (insert check set, set active, replace seeded bank) followed by `assess` (markability, then `ready` + `Scheduler.ensureScheduled`). `AppContext.start()` runs at every launch; the queue only starts after setup completes.

## Goals / Non-Goals

**Goals:** seed once, atomically, with no LLM or marker calls; work in dev and packaged builds.

**Non-Goals:** a UI for templates, re-seeding or updating seeded cards when the template changes, seeding other templates.

## Decisions

- **`TemplateSeeder` in `src/main/templates/seed.ts`** takes the repo, scheduler and template path. `seedSolarSystem()` reads the setting first and only loads the file when seeding is needed, so normal startups do no file I/O.
- **One `repo.tx`** wraps the top-level deck check, deck creation, cards, check sets, bank entries, FSRS states and the setting write. A crash mid-seed leaves nothing behind and no record, so the next start retries.
- **Markability marked passed without running** (`setMarkability(id, true)`): the bundled checks are verified offline by validation and by the opt-in live Jev test, and running the marker at startup would need a configured marker.
- **Called from `AppContext.start()`** before the queue starts, wrapped in try/catch that logs, so a bad template never blocks startup. Alternative (setup wizard) rejected: existing users would never get it.
- **Path resolution** mirrors `fixturesFile()`: packaged → `process.resourcesPath/templates/solar-system.json` (new `extraResources` entry); dev → `app.getAppPath()/resources/templates/solar-system.json`.
- **Existing deck check** via a new `Repo.topLevelDeckNamed(name)` (case-insensitive, trimmed), matching deck-name uniqueness.

## Risks / Trade-offs

- [Template content changes in a later version are not applied to already-seeded users] → Accepted; out of scope.
- [Seeded check sets are marked passed without a run on this user's marker] → The live alignment test guards the content against Jev; Laya users can still appeal or repair.
