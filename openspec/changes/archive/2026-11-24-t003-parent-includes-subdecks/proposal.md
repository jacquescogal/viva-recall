# Proposal

## Why

Decks can now nest (R-001), but selecting a parent deck still only reaches the cards filed directly in it. A user who selects "Solar System" to study, see stats, browse the Library or export expects everything under it, including its subdecks' cards.

## What Changes

- Study (due queue and study ahead) treats each selected deck as that deck plus all its subdecks.
- Study-screen statistics (due count, counted reviews, retention, maturity), the forecast calendar and the "due next" figures do the same.
- The Library deck filter matches cards in a selected deck or any of its subdecks; Export of the shown cards follows, since it exports what the table shows. Rows keep showing each card's full deck path.
- An empty selection still means all decks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `review-scheduling`: selecting a deck for study includes its subdecks (due queue and study ahead).
- `study-stats`: statistics and the forecast for a selected deck include its subdecks.
- `library`: the deck filter and Export include the selected decks' subdecks.

## Impact

- `src/main/services/study.ts`, `src/main/services/studyStats.ts`: expand deck ids with `Repo.descendants` at the service boundary; repository queries are unchanged.
- `src/renderer/src/libraryFilter.ts`: `filterCards` takes the deck list and expands the selection with the shared `descendantIds` helper; `src/renderer/src/screens/Library.tsx` passes its decks.
- Tests in `study.test.ts`, `studyStats.test.ts`, `libraryFilter.test.ts`. No IPC or schema changes.

## Assumptions

- Selecting both a parent and one of its subdecks counts each card once (expansion is deduplicated).
- The per-card time estimate stays global (it uses recent answer durations across all decks), as today; only deck-scoped figures expand.
- The forecast's per-deck breakdown keeps attributing each card to the deck it is filed in (so a subdeck's cards appear under the subdeck), since that is the deck the card belongs to.
- New requirements are ADDED rather than rewriting the existing ones, keeping the existing requirement text intact.
