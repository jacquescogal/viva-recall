# Design

## Context

Decks form a tree (`decks.parent_id`, migration 5). Subdeck expansion happens in two places: `Repo.descendants` in main (study, stats) and `descendantIds` in `src/shared/deckTree.ts` (Library filter, Manage decks). The Study screen decides "all decks" itself by sending every deck id it knows. `deckStats` rolls card and due counts up the tree in SQL.

## Goals / Non-Goals

**Goals:** store a deck state, derive the effective state, and apply the state rules to study, Study statistics, deck lists, per-deck due counts and the Library's unfiltered list, all decided in main.

**Non-Goals:** UI controls for changing a deck's state (T-015); showing state badges; changing deletion.

## Decisions

- **Column, not table.** Migration 7: `ALTER TABLE decks ADD COLUMN state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','inactive','archived'))`.
- **Effective state in SQL.** A shared recursive CTE ranks states (active 0, inactive 1, archived 2) and walks from top-level decks down, taking `max(parent rank, own rank)`. Decks whose parent is missing are treated as roots; decks on a corrupt cycle (unreachable from a root) fall back to their own state. `listDecks`, `getDeck`, `listCards` and `deckStats` use it, so there is one definition.
- **Selection resolution in main.** `Repo.studyDecks(selected)`: an empty selection gives every effectively active deck; otherwise each selected deck that is not effectively archived expands to the descendants with the same effective state. Since a descendant is never less strict than its ancestor, "same effective state" means: an active deck brings active subdecks; an inactive deck brings inactive (non-archived) subdecks. `StudyService.due` and every `StudyStatsService` method call it instead of `descendants`. `descendants` itself is unchanged (moving and deleting still need the full subtree).
- **Study screen sends `[]`** for "all decks", so main applies the rule; the session record keeps `[]` and `dueNext([])` resolves the same way.
- **Library.** `decks:list` omits archived decks by default, so the Library's `descendantIds` expansion never reaches archived subdecks (a subtree under an archived deck is wholly archived). `cards:list` without a deck omits cards in effectively archived decks. No Library code changes are needed.
- **`decks:list` arguments** are `[] | [{ includeArchived?: boolean }]`, so existing `call('decks:list')` callers keep working.
- **Per-deck due counts** in `deckStats` roll up only subdecks with the same effective state as the root, and are 0 for archived decks. Card counts still roll up every subdeck because Manage decks derives "own cards" from them.
- **Submit guard.** `StudyService.submit` refuses a card whose deck is effectively archived (a stale queue could otherwise mark one).
- **Import/export** look up deck names with `includeArchived` so an import naming an archived deck reuses it instead of failing on a name clash.

## Risks / Trade-offs

- T-008 edits `dueCards`/`deckStats` in parallel; edits here are kept to added CTE text and conditions to keep merges small.
- The study-stats spec still says "empty selection means all decks"; the deck-management requirement "All decks means active decks" refines it.
