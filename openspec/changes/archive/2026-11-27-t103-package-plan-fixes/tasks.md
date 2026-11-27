# Tasks

## 1. Free cards only

- [x] 1.1 Plan only template-0 cards as free cards; skip and count cloze notes, reverse-only notes, reverse cards and templates 2+, with messages per reason and per note type; remove planClozeNote, the cloze mapping and relaxGaps (verify: plan.test.ts)
- [x] 1.2 Validate mapping indexes with Number.isInteger and count skipped cards only for imported notes (verify: plan.test.ts)

## 2. Hostile input

- [x] 2.1 Cap bold/italic nesting, make every delimiter search linear, cap fields at 1 MB, never decode a lone surrogate (verify: clean.test.ts hostile and linear-time tests, plan.test.ts hostile test)
- [x] 2.2 Re-check cancellation before inspectPackageMedia returns, and skip cloze notes' images and fields over the size cap (verify: media.test.ts)
- [x] 2.3 Look up planned images by hash in one map and count a repeated template-0 card (verify: plan.test.ts 20,000-image timing test)

## 3. Checks

- [x] 3.1 Run npm test, typecheck, lint, e2e, `openspec validate t103-package-plan-fixes --strict` and `openspec validate --specs --strict`
