# Tasks

## 1. Template format and loader

- [x] 1.1 Add `src/main/templates/template.ts` with the zod template schema, `validateTemplate`, `loadTemplate` and card flattening with deck paths; verify with unit tests in `template.test.ts` for valid load, bad format version, duplicate deck names / card ids and invalid card check sets

## 2. Solar System content

- [x] 2.1 Write `resources/templates/solar-system.json` (Solar System > Planets / Moons / Sun & Small Bodies, about 30 free-text cards with check sets and 3 to 5 test answers each); verify the offline test validates every card and checks the tree and card count

## 3. Live alignment

- [x] 3.1 Add `src/main/marker/solarSystem.live.test.ts` (skipped without `TYPESAFE_API_KEY`) that marks each card answer and test answer with Jev at 0.7 / 0.3 and reports mismatches with misfired checks; verify it is skipped by `npm test` without a key
- [x] 3.2 Run `TYPESAFE_API_KEY=... npm test -- solarSystem.live` and tune check sets / test answers until there are no mismatches; verify the run passes
- [x] 3.3 Run `npm test` and `npm run typecheck`; verify both pass
