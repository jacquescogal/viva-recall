# Tasks

## 1. Storage

- [x] 1.1 Migration 24 `card_variants` (table, `cards.use_variants`, `cards.variant_error`, `generation_jobs.variants`)
- [x] 1.2 Repo: variant rows, job flag, stale marking in `updateCardText`, delete with the card; `Card` fields and shared types

## 2. Prompt and service

- [x] 2.1 `src/main/prompts/variants.ts` (versioned) and its entries in `prompts.test.ts`
- [x] 2.2 `VariantService`: validation with one repair retry, generate, recheck, delete, setUseVariants, afterChecks
- [x] 2.3 Generation queue and `CardService.create` options: writing-time variants that never fail the card

## 3. Wiring and tests

- [x] 3.1 Context, IPC channels and `cards:create` options; e2e stub reply
- [x] 3.2 Tests for every scenario (`variants.test.ts`, queue, migration, IPC schema)

## 4. Review follow-ups

- [x] 4.1 Self-marked creates with variants: one background variant call, no checks; per-card in-flight guard with `variants:inProgress`
- [x] 4.2 Near-duplicate wording (word lists, one filler word) and the migration-24 upgrade test
