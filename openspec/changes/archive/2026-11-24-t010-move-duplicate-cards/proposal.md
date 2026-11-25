# Proposal

## Why

Users reorganising their decks (R-003) can only move cards by deleting the whole deck they are in, and can only reuse a card's question, answer and checks by retyping it and waiting for generation again. They need to move a selection of cards to another deck without losing any history, and to duplicate a card into a deck as a fresh card that starts its own schedule.

## What Changes

- New main-process operation to move a set of cards to another deck in one transaction. Cards keep their check versions, marks, appeals, regression bank, review log and FSRS state, exactly as when cards move because their deck is deleted. A missing target deck, or any missing card, fails the whole move and changes nothing.
- New operation to duplicate a card into a deck. The copy has the source's question, answer, manual-marking flag, status, and card kind with its multiple-choice options. The active check set is copied as version 1 with its markability verdict and data; bank entries are copied. The copy gets a fresh schedule that is due now, and no marks, appeals, repair sessions or review log.
- IPC: new `cards:move` and `cards:duplicate` channels. Both broadcast the cards-changed event.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `card-authoring`: adds moving cards between decks and duplicating a card.

## Impact

- `src/main/db/repo.ts` (`moveCards`, `duplicateCard`), `src/main/services/cards.ts` (`move`, `duplicate`), `src/main/ipc.ts`, `src/shared/ipc.ts`.
- Tests in `src/main/db/decks.test.ts` and `src/shared/ipc.test.ts`.
- No migration and no UI in this change.

## Assumptions

- Moving an empty list of cards is refused by IPC validation (at least one id), and a list naming a card that no longer exists fails the whole move, so a stale selection never half-moves.
- Moving a card to the deck it is already in is allowed and is a no-op apart from `updated_at`.
- Status is copied as-is, except that a card still `queued` or `generating` is duplicated as `queued` and put in the generation queue, because the copy has no job of its own. `status_reason` is copied with the status, so a `needs_attention` or `failed` copy explains itself.
- The fresh schedule is created only when the copy is `ready` or the source already had a schedule; other copies get one when they first become ready, the same as any new card. "Due now" means the empty FSRS state created at the moment of duplication.
- The copied check set keeps the source version's author, fix type, prompt version and saved-anyway flag, with no parent version. Bank entries keep their answer, expected verdict, source and creation time (so their order is kept).
- A multiple-choice card is always duplicated as `ready` and never queued for generation, since multiple-choice cards have no generated checks.
- Duplicating into a deck that does not exist, or duplicating a card that does not exist, fails and creates nothing.
