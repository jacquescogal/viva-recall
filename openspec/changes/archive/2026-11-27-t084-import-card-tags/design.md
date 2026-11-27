# Design

## Context

Import is planned by `buildPlan` (src/main/import/plan.ts) for both the preview and the commit; `CardService.import` re-plans inside one `repo.tx` and writes cards and decks. `parseDelimited` already reads a `#tags column:` header line into `anki.tagsCol`, and `buildPlan` currently treats that column only as metadata. The tags engine (src/shared/tags.ts, T-083) provides `normaliseTags`/`parseTags`, which throw `TagError` for a whole list, and the repo helpers `insertCardTags`/`replaceCardTags`.

## Goals / Non-Goals

**Goals:**
- One per-row tag parser that later importers (cloze notes, T-090) can call on their own rows.
- Tags in the preview counts and sample, and in the committed import, with no change for files without tags.

**Non-Goals:**
- Tag editing in the import panel (adding tags to every imported card, renaming tags). Only the column choice is new.
- Merging tags onto duplicate rows that are skipped: a skipped row's tags are ignored.

## Decisions

- **Per-row parser `rowTags(cell)` in plan.ts** returns `{ tags, dropped }`. It splits on whitespace and checks each token alone with `normaliseTags([token], { max: Infinity })`, catching `TagError` to drop and count it, so one bad tag never costs the row its other tags. Case-insensitive duplicates are folded by `tagKey`; after that, tokens beyond `TAGS_PER_CARD_MAX` are dropped and counted. Alternative: `parseTags` on the whole cell and drop all tags on error; rejected because it throws away valid tags.
- **Mapping guess.** `headerMapping` adds `tags` when a header named `tags` exists; the header-line branch sets `tags: anki.tagsCol` when present. The key is omitted otherwise, so mappings for untagged files compare equal to before. An explicit user mapping is used as given (missing `tags` = none).
- **Metadata flag.** A column is metadata when it is a notetype/tags/GUID column *and* is not the mapped tags column. The default note-column choice still skips the tags column, so question and answer guesses do not change.
- **Plan shape.** `PlannedCard`/`ImportCard` gain `tags: string[]` (file order in `cards`, `sortTags` order in `sample`, matching how `Card.tags` reads back). `ImportPlan.tags = { distinct, dropped }`, counted over cards to import only; `distinct` folds by `tagKey`.
- **Writing.** Inside the import transaction, `repo.insertCardTags(card.id, c.tags)` after each card is created (cards are new, so insert equals replace). Using `TagService` would also work (its `repo.tx` nests as a savepoint) but would broadcast a change per card; the import already broadcasts once.
- **Export.** `CsvCard.tags?: string[]`. `toCsv` appends a `tags` header and a space-joined cell per row only when some card has tags, so untagged exports are unchanged. `exportCsv` passes `Card.tags`.
- **Panel.** A fifth `ColumnSelect` "Tags" (optional, "None" first) after Options, a native `<select>` like the others, so it is in Tab order and changed with arrow keys. The preview line shows distinct and dropped counts when a tags column is mapped, and the sample table gains a Tags column then.

## Risks / Trade-offs

- [A large file with many unique tags] → counting is a Set over at most 5,000 rows × 20 tags; negligible.
- [A tags column that is really prose, e.g. a header mis-named `tags`] → each word becomes a tag; the preview shows the count and sample before anything is written, and the user can set Tags to None.
