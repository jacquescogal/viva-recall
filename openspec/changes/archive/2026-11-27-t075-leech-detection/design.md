# Design

## Context

FSRS state lives in `fsrs_cards.state_json`; its `lapses` counts Again ratings in Review state. `Scheduler` (`src/main/domain/scheduler.ts`) is the only writer of a card's state outside e2e seeding: `apply` (new rating), `override` → `replay` (appeals, Easy upgrade), `undo` (restores `state_before`) and `resetSchedule` (empty state). T-072 added `cards.suspended` (`user` | `leech` | NULL) and `Repo.setSuspended`. `StudyService` refuses new ratings of suspended cards but allows undo; appeals replay regardless.

## Goals / Non-Goals

**Goals:** derived leech status from live lapses; optional automatic `leech` suspension at the crossing; lifting it when a correction takes the card back below; settings and data for T-076.

**Non-Goals:** any leech UI (badge, filter, settings controls, "Fix with assistant" — T-076); storing leech status; recomputing suspensions on a threshold change.

## Decisions

- **Hook, not policy, in the scheduler.** `Scheduler(repo, paramsFor, onLapsesChanged?)`, third constructor argument, called inside the same transaction with `(cardId, before, after)` whenever a write changes the card's lapses (`apply`, `undo`, `replay`, `resetSchedule`). The scheduler stays free of config; existing `new Scheduler(repo)` call sites are unchanged. `override` reaches it through `replay`.
- **Policy in `src/main/domain/leech.ts`.** `leechHook(repo, settings)`: if auto-suspend is on, `before < t ≤ after`, the card is ready and not suspended → `setSuspended([id], 'leech')`. Else if `after < before`, `after < t` and the card is suspended as `leech` → unsuspend. `user` is never touched. `crossedIntoLeech(before, after, t)` is shared with `StudyService`.
- **Result flags computed from the log entry.** `StudyService` takes `leech: () => LeechSettings`; after a rating it compares `state_before.lapses` and `state_after.lapses` of the returned entry against the threshold (`becameLeech`), and reads the card's suspension for `leechSuspended`. Rate channels return `ReviewLogRow & LeechOutcome`; `SubmitResult` `marked`/`choice` carry the same optional flags. Flags are only present when true, so existing consumers see the same shape.
- **Lapses in card reads.** A correlated subquery `json_extract(state_json, '$.lapses')` on `fsrs_cards` is added to the five card queries that map through `Repo.card` (`getCard`, `listCards`, `listCardsSince`, `dueCards`, `examCandidates`) and to `searchCards`; NULL (no schedule) maps to 0. `Card.lapses: number` and `CardSearchHit.lapses: number`.
- **`isLeech(card, threshold)`** in `src/shared/leech.ts` (`status === 'ready' && lapses >= threshold`), so the renderer and main agree. Bounds `LEECH_THRESHOLD_MIN/MAX` and `DEFAULT_LEECH` live there too.
- **Config** follows `limits`/`fsrs`: `AppConfig.leech?`, `clampLeech` (whole number 2–99, boolean auto-suspend, defaults otherwise), `ConfigStore.save` keeps the stored value when omitted, schema entry optional.
- **Threshold changes are future-only** (rejected: mass recompute on save — surprising, and would undo the learner's manual unsuspends).

## Risks / Trade-offs

- [Correlated subquery per card row in large lists] → primary-key lookup on `fsrs_cards`; lists already do per-row work.
- [Study session retry after an automatic suspension would be refused] → the Study screen skips the retry when the result reports `leechSuspended`.
- [Undo of the crossing rating on a learner-suspended card] → the card stays suspended (reason `user`).

## Migration Plan

None. Old configs read the defaults; old builds ignore the `leech` key.
