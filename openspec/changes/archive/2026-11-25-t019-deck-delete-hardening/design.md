## Context

Follow-ups from the T-015 and T-005 reviews. All changes are small and local.

## Decisions

- **Archived subdeck count**: `ManageDecks` already has the full deck list (archived included) and each row's direct subdeck ids; it counts those whose effective state is archived (`isArchived`) and passes the number to `DeckRow`. `subdeckDeleteNote(count, parentPath, archived = 0)` adds ", including N archived subdeck(s)," after "its N subdecks" when `archived > 0`.
- **Migration 9**: the `refs` discovery and the per-table `UPDATE OR IGNORE` / `DELETE` loop are removed; `merge` moves cards, merges or reparents subdecks and deletes the source deck. The current schema has no other table referencing `decks`, so behaviour for real databases is unchanged. If a future table references decks, its own migration (which runs after 9) owns its data.
- **Migration list**: entries ordered 9 then 10; the comment states 8 is exams, 9 nests flat Anki decks, 10 relaxes mark references, and that the runner applies by id.
- **`filterDecks`**: removed with its test; the deck picker's `includeArchived` already does this job.

## Risks / Trade-offs

- A database that somehow had a foreign-key row pointing at a merged flat deck from another table would now fail the delete with foreign keys on. No such table exists in the schema, so this is accepted.
