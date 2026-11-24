# Design

## Context

Cards are marked by Jev answering yes/no checks; `decide` turns the probabilities into a verdict (see `openspec/specs/answer-marking`). Check sets are validated by `validateCheckSet` in `src/shared/checkSet.ts`. Deck nesting (T-001) is being built in parallel and seeding (T-017) comes later, so this change only defines the content and its format.

## Goals / Non-Goals

**Goals:**
- A template format that describes a deck tree independently of how decks are stored.
- Content proven against the real marker before it ships.

**Non-Goals:**
- Seeding into the database, first-run detection, UI.
- Multiple-choice cards.

## Decisions

- **Nested deck tree, cards inside decks.** `deck: { name, children?, cards? }`. It reads like the tree the user will see and needs no cross-references. The loader flattens it to `{ card, deckPath: string[] }` for the seeder. Alternative: flat decks list plus `deck` keys on cards; rejected as more error-prone to hand-edit.
- **zod schema for the template, reusing `CheckSetSchema` via `validateCheckSet(..., { generated: true })` per card.** The template-level schema keeps `check_set` as `unknown`, then each card is validated separately so errors name the card. Same rules as freshly generated checks, so seeded cards behave like user cards that reached `ready`.
- **`format_version: 1` literal.** A future format bump fails loudly rather than being misread.
- **Live test reuses `JevMarker`, `STANDARD_CHECKS`, `requiredCheckIds` and `decide` directly** instead of `MarkingService`, so it needs no repo. Requests run with small concurrency to stay under rate limits. Mismatches are collected, printed as a report (card id, answer, expected vs actual verdict, and each check whose band disagreed with what that verdict needed, with its probability), then asserted empty.
- **Checks drafted with the generator prompt's rules, committed as static JSON** and iterated against live Jev until the live test passes.

## Risks / Trade-offs

- [Jev model drift could flip a seeded verdict later] → the live test is the regression check; rerun it when `jev` model changes.
- [Static checks are not regenerated when prompts improve] → acceptable for a starter deck; the cards can be repaired like any other once seeded.
