# Proposal

## Why

The bundled Solar System template (deck-templates) exists but nothing puts it in the library. New and existing users should get a ready-to-study starter deck the first time they run a version that includes it, without spending generator calls and without it coming back after they delete it.

## What Changes

- At app startup (not in the setup wizard, so existing users get it too) the main process seeds the bundled Solar System template once, recorded in the `seeded_templates` setting.
- Seeding creates the nested decks and cards in one transaction: each card is a ready free-text card with manual marking off, its bundled check set stored as version 1 (author `generator`, prompt version `template:solar-system@<format version>`, markability passed), its test answers as `seeded` bank entries, and a fresh FSRS schedule. No generation job is enqueued and no generator request is made.
- If a top-level deck named "Solar System" already exists, nothing is created but the seeding is still recorded.
- The template file is resolved for dev and packaged builds the same way the calibration fixtures are, and `resources/templates` is shipped as an extra resource.

## Capabilities

### New Capabilities

### Modified Capabilities
- `deck-templates`: adds the requirement that the Solar System template is seeded once at startup.

## Impact

- New `src/main/templates/seed.ts` (+ tests); `src/main/context.ts` runs it in `start()`; `src/main/index.ts` resolves the template path; `src/main/db/repo.ts` gets a small top-level-deck lookup; `package.json` adds `resources/templates` to `extraResources`.
- No schema migration: the record lives in the existing `settings` table.

## Assumptions

- `<version>` in `template:solar-system@<version>` is the template's `format_version` (currently 1); the template file has no separate content version.
- The `seeded_templates` setting is an object keyed by template id (`{ "solar-system": { version, seeded_at, created } }`), so other templates can be added later.
- If the template file is missing or invalid, startup continues without seeding and nothing is recorded, so a fixed build seeds on its next start. The error is logged.
- The template card id is not stored on the card: idempotence comes from the setting written in the same transaction, and the card schema stays unchanged.
- The existing-deck check is case-insensitive and trimmed, matching how deck names are kept unique.
- `electron.vite.config.ts` needs no change: the template is read at runtime from disk, not bundled.
