## Why

Reviews of T-015 (deck states) and T-005 (nested Anki decks) left follow-ups: the delete dialog's counts rely on `deckStats` rolling up archived subdecks' cards with no test guarding that, the dialog does not say how many of the subdecks it counts are archived (they are hidden elsewhere, so the number can surprise), a test-only `filterDecks` helper lingers in the Library filter module, and migration 9 discovers other deck-referencing tables through `PRAGMA foreign_key_list` and repoints or deletes their rows generically, which is broader than the upgrade it performs. Its comments also describe the migration list wrongly ("9 is reserved") and list 10 before 9.

## What Changes

- Add a repo test pinning that an active parent's `deckStats` card total includes an archived subdeck's cards.
- The Manage decks delete dialog says how many of the deck's direct subdecks are effectively archived ("including N archived subdecks") when there are any.
- Remove the unused `filterDecks` helper and its test (the deck picker already filters archived decks through `includeArchived`).
- Migration 9 changes only `cards.deck_id` and `decks` rows; the generic table discovery is dropped. Its behaviour for cards and decks is unchanged.
- Fix the migration list comment so it describes ids 8, 9 and 10, and list 9 before 10.
- Add a test pinning that a flat deck named "Ratio::" merges into its sibling "Ratio".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `deck-management`: delete dialog names the archived subdeck count; roll-up card counts include archived subdecks (scenario added).
- `card-import-export`: the flat-deck upgrade changes only decks and card deck assignments; trailing-separator names merge into the sibling.

## Impact

- `src/main/db/migrations.ts`, `src/main/db/ankiDecks.test.ts`, `src/main/db/deckStates.test.ts`
- `src/shared/deckTree.ts` (+ test), `src/renderer/src/screens/Library.tsx`
- `src/renderer/src/libraryFilter.ts` (+ test)

## Assumptions

- Migration 9 has not shipped, so editing its body is allowed. No table besides `cards` and `decks` references `decks` in the current schema, so dropping the generic discovery changes nothing for real databases; the existing test that exercised it with an ad-hoc `exam_decks` table is replaced by one asserting that other tables are left untouched.
- "Archived subdecks" in the dialog counts direct subdecks whose effective state is archived (the same set the dialog's subdeck count covers).
- `filterDecks` is removed rather than wired in: the Library deck filter is the deck picker, which already hides archived decks unless `includeArchived` is set.
- Wording: "With “Move”, its 3 subdecks, including 2 archived subdecks, move up a level …"; the clause is omitted when none are archived.
