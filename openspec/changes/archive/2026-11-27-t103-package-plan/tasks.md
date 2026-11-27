# Tasks

## 1. Text conversion

- [x] 1.1 Add and export `escapeText` in `src/shared/richText.ts`, with round-trip tests `toPlainText(escapeText(x)) === x` in `richText.test.ts` (verify: npm test)
- [x] 1.2 Add `htmlToSource` and `imageSources` to `src/main/import/clean.ts` (bold/italic, lines, lists, maths, images, sounds, entities, escaping, parser check with fallback), with tests in `clean.test.ts` (verify: npm test)

## 2. Planner

- [x] 2.1 Extract `createDeckResolver` from `buildPlan` in `src/main/import/plan.ts` with no behaviour change (verify: existing plan tests pass)
- [x] 2.2 Add package plan types to `src/shared/types.ts` and `inspectPackageMedia` in `src/main/import/package/media.ts`, with tests for too large, unsupported, damaged and missing images (verify: npm test)
- [x] 2.3 Add `buildPackagePlan` (mappings, reverse/free notes, `planClozeNote`, decks, tags, suspension, duplicates, card identity and reviews, card limit, summary) in `src/main/import/package/plan.ts`, with tests for every spec scenario in `plan.test.ts` (verify: npm test)

## 3. Checks

- [x] 3.1 Run npm test, npm run typecheck, npm run lint, npm run e2e, `openspec validate t103-package-plan --strict` and `openspec validate --specs --strict` and fix failures
