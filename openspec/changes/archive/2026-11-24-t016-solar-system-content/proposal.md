# Proposal

## Why

New users open an empty library and have nothing to study until they write cards and wait for checks to be generated. R-006 asks for a Solar System starter deck seeded on first run. Before it can be seeded (T-017), the content itself must exist, be valid, and be proven to mark correctly with Jev, so a first-time user never meets a starter card the marker gets wrong.

## What Changes

- Add a bundled deck template, `resources/templates/solar-system.json`: a format version, a deck tree (Solar System > Planets / Moons / Sun & Small Bodies) and about 30 free-text cards. Each card has a question, an answer, a pre-generated check set and 3 to 5 seeded test answers with expected verdicts. Checks are static JSON (drafted with the generator prompt, then hand-tuned), not generated at runtime.
- Add a typed loader and validator for deck templates in `src/main/templates/template.ts`.
- Add an offline unit test that validates every card in the bundled template.
- Add an opt-in live test (`src/main/marker/solarSystem.live.test.ts`) that marks every card's own answer and every seeded test answer with Jev at the default 0.7 / 0.3 thresholds and reports each mismatch with the card, the answer and the checks that misfired. It is skipped without `TYPESAFE_API_KEY`.

## Capabilities

### New Capabilities
- `deck-templates`: bundled starter-deck content: the template file format, its validation, and the guarantee that bundled cards mark as intended.

### Modified Capabilities
None. Seeding the template on first run is a later change (T-017).

## Impact

- New files only: `resources/templates/solar-system.json`, `src/main/templates/template.ts`, `src/main/templates/template.test.ts`, `src/main/marker/solarSystem.live.test.ts`.
- No database, IPC or UI changes. No new dependencies (uses zod and the existing `validateCheckSet`).
- `resources/**/*` is already in the packaged `files`, so the template ships with the app.

## Assumptions

- The template's deck tree uses deck names that are unique case-insensitively across the whole tree, so it can be seeded under the existing unique-deck-name rule whatever nesting model T-001 lands.
- The template validator applies the generator-output rules (`validateCheckSet` with `generated: true`): a correct paraphrase, a wrong misconception answer, and a wrong incomplete answer when the rule has two or more groups.
- "Every card's expected answer is marked correct" means the card's own `answer` text submitted as `learner_answer`.
- Every card is free text; the format has no multiple-choice card type.
