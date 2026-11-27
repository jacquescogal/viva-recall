# Design

## Context

See proposal.md (Why). `Scheduler.ensureScheduled` gives a newly ready card an empty FSRS state due now, and
`StudyService.due` returns every ready card with `due_at <= now` in the selected decks (`Repo.studyDecks` expands
the selection to subdecks sharing its effective state). Statistics count review-log entries with `superseded_by`
NULL or self (schedule resets); overrides append a replacement with the original's `state_before` and supersede the
original. The undo engine (T-070, migration 14) adds `review_log.undone_at` in parallel.

## Goals / Non-Goals

- Goals: the pure admission rule, the per-deck data and config, the limited `study:due`, held-back counts and the
  IPC the Settings/deck UI (T-078) and Study lobby/forecast (T-079) need.
- Non-goals: any renderer UI; limits on exams; a cap across all decks; per-day "extend today's limit" actions.

## Decisions

- **Pure `admit` in `src/main/domain/limits.ts`.** Input: candidates in due order (`cardId`, `deckId`, `kind`), the
  parent map, per-deck overrides, the global defaults, today's done counts per deck (own deck only) and the set of
  selection roots (null = no selection). It aggregates done counts up the ancestor chain, then walks candidates:
  learning → admit; otherwise the card's chain is its deck up to the highest selection root on the chain (the whole
  chain with no selection); admit if every deck on it has remaining allowance, and decrement each. Returns
  `{ admitted, heldBack: { new, review } }`. Greedy in due order, so the earliest-due cards win, and a card blocked by
  a full parent does not use the subdeck's allowance. Alternative (one global cap plus subtree caps) was rejected by
  the per-deck decision.
- **Kinds from FSRS state.** `state` 0 → new, 2 → review, 1/3 → learning, read with `json_extract` from
  `fsrs_cards.state_json` for all due cards in one query (new repo method `dueCardStates`, same filter as
  `dueCards`), so `dueCards` itself stays untouched (T-072 also edits its filter; keep the two in step). Done-today
  classification uses `json_extract(state_before_json, '$.state')`.
- **Done today = live entries.** `Repo.reviewsDoneSince(sinceIso)` counts entries with `superseded_by IS NULL` and
  `undone_at IS NULL` (migration 14), grouped by the card's current deck and kind, across all decks (a root's subtree
  can include decks outside the selection, e.g. archived ones). The day starts at `localDayStart(localDate(now, tz),
  tz)`, the same tz handling as the forecast. Migration 16 indexes `review_log(reviewed_at)` so only today's entries
  are read.
- **Config.** `AppConfig.limits { newPerDay, reviewsPerDay }`, defaulted and clamped (0–9999, rounded) in
  `ConfigStore.get`. `AppConfigSchema.limits` is optional and `ConfigStore.save` keeps the stored limits when a
  payload omits them (the same pattern as backups), so older payloads neither fail nor reset them. The services get a
  `limits: () => DailyLimits` provider (context passes `() => config.get().limits`; tests use defaults).
- **Shared glue.** `todayQueue(repo, selected, now, tz, global)` in `study.ts` builds candidates and runs `admit`;
  `StudyService.due` and `StudyStatsService.stats/forecast` both use it so counts and the queue agree.
- **Migration 16** adds the two `decks` columns and the `review_log(reviewed_at)` index. The runner applies any id not
  yet in `schema_migrations` in id order, so a gap (15 not yet present) is fine and it runs later on databases that
  already have 16.
- **IPC.** `study:due` 4th arg `{ ignoreLimits?: boolean }`; `decks:setLimits [id, { newPerDay, reviewsPerDay }]`
  with ints 0–9999 or null, returning the updated deck. The repo also validates the range.

## Risks / Trade-offs

- [Selecting both a deck and its subdeck] → the subdeck's chain stops at the highest selected deck, so the parent's
  allowance still caps both; no double allowance.
- [The queue is built for both stats and forecast on every lobby refresh] → a fixed number of queries whatever the
  card count (selection, due cards, their states, decks, today's indexed log count); a test bounds it at 3000 cards.

## Migration Plan

Migration 16 adds two nullable columns and an index; no data changes. Rollback is not needed (columns are ignored by older code).
