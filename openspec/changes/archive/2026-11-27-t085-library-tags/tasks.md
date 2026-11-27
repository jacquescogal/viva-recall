# Tasks

## 1. Engine

- [x] 1.1 Batch tag helpers in `repo.ts` (one prepare, one timestamp, changed ids), per-card helpers delegating; `TagService` uses them and skips the notice when nothing changed
- [x] 1.2 Service tests: addTags notifies with null, add/remove bump `updated_at`, no-op add/remove touch nothing and send no notice

## 2. Library

- [x] 2.1 `LibraryFilters.tag` with filtering, filters key, `searching` and `clearSearch`; unit tests
- [x] 2.2 Tag chips on rows and the Tag filter select (from `tags:list`)
- [x] 2.3 Add tag / Remove tag inline panels with inline errors, flash and focus rules; styles in an own CSS section
- [x] 2.4 Library screen tests for the filter, chips and bulk panels

## 3. End to end

- [x] 3.1 Tagged cards in the e2e fixture, tag filter and bulk-tag screenshots (light and dark), keyboard-only bulk Add tag in the walkthrough
