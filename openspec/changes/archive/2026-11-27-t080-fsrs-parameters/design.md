# Design

## Context

`src/main/domain/scheduler.ts` holds one module-level `fsrs()` instance (library defaults: retention 0.9, maximum interval 36500, fuzz off). `step` is pure and used by `Scheduler.apply`, `override` (through `replay`) and tests. `undo` restores the stored state before and never calls `step`. Config lives in `ConfigStore` (settings row `config`); daily limits and backups already use the "optional in the schema, kept when omitted, clamped on read" pattern. Decks form a tree through `parent_id`.

## Goals / Non-Goals

**Goals:** per-card parameters at rating time; deck override inherited down the tree; deterministic replay with fuzz on; a hard maximum-interval cap.

**Non-Goals:** custom weights or an optimizer, toggling short-term steps, rescheduling existing due dates, any UI (T-081, T-082).

## Decisions

- **`FsrsSettings` = `{ desiredRetention, maximumInterval, enableFuzz }`**, `DEFAULT_FSRS_SETTINGS` exported from the scheduler (0.9, 36500, true) and reused by `DEFAULT_CONFIG.fsrs`, so the defaults are defined once (same as daily limits). Range constants live in `@shared/types` so the IPC schema and the repo share them.
- **`step(state, grade, at, params = DEFAULT_FSRS_SETTINGS)`** gets an FSRS instance from `fsrsFor(params)`, a small `Map` cache keyed by the three values, built with `generatorParameters({ request_retention, maximum_interval, enable_fuzz })` (library default `w`, `enable_short_term`). Instances are reused; their seed is set per call, and calls are synchronous, so sharing is safe.
- **Hard cap.** The library caps each interval but then forces Hard < Good < Easy by one day each, which can pass the cap. `step` cuts `scheduled_days` to the maximum and moves `due` to review time + maximum days when that happens. Alternative (accept the overshoot) breaks the "at most N days" contract.
- **`Scheduler(repo, paramsFor = () => DEFAULT_FSRS_SETTINGS)`.** `apply` and `replay` call `paramsFor(cardId)` once per call. The default keeps every existing `new Scheduler(repo)` call site working with the app's defaults.
- **Resolution in `AppContext`:** `repo.deckRetentionForCard(cardId)` walks the card's deck and its ancestors with a recursive CTE and returns the nearest non-NULL `desired_retention`; else `config.get().fsrs.desiredRetention`. Maximum interval and fuzz are global. Rejected: storing parameters per review entry (bigger change, and replay with current parameters is what the learner would expect after changing a setting).
- **Determinism.** ts-fsrs 4.7.1's default seed is `${review_time}_${reps}_${difficulty*stability}`, built from the card state before and the review time only, so a replay of the same history with the same parameters is bit-for-bit the same. A test asserts this with fuzz on.
- **Config.** `AppConfig.fsrs?` (optional like `backups`; the main process always fills it in). `clampFsrs` keeps retention within 0.70–0.97, the maximum interval a whole number within 1–36500, fuzz a boolean, falling back to defaults. `ConfigStore.save` keeps the stored `fsrs` when a payload omits it.
- **Migration 17** `deck_desired_retention`: `ALTER TABLE decks ADD COLUMN desired_retention REAL`. `Repo.setDeckRetention` validates the range and the deck; IPC `decks:setRetention` validates with zod and returns the deck through the same `decksChanged` path as `decks:setLimits`.

## Risks / Trade-offs

- [Fuzz on changes intervals that existing tests may pin] → tests compare against `step` with the same parameters, or pass fuzz off where the exact interval is incidental to what they check.
- [Replay after a settings change gives a different state than the original ratings did] → documented in the spec: replay uses the parameters at replay time.
- [Cache growth] → at most one entry per distinct (retention, interval, fuzz) triple; bounded by the handful of values a learner sets.

## Migration Plan

Migration 17 adds a nullable column; no data rewrite. Old configs read the defaults. Rollback: older builds ignore the column and the `fsrs` key.
