# Design

## Context

See proposal.md (Why) and the `card-import-export` and `library` delta specs for the required behaviour.

What the code already gives us:
- **Card creation:** `CardService.create` trims the text, inserts a card as `queued`, and calls `GenerationQueue.enqueue`. That writes a persisted job, emits `cardsChanged` for the card, and pumps the queue at the configured concurrency (default 2).
- **Card status:** `cards.status` has a `CHECK` constraint over five statuses, so a new status would mean rebuilding the table. This design avoids one.
- **Manual cards without checks:** these already work.
  - Study short-circuits to self-rating when `manual_marking` is set (`study.ts`).
  - Turning manual off with no active check set enqueues generation (`cards.ts` `applyManual`).
  - Card detail shows "No checks yet".
- **Deck names:** `Repo.deckName` trims names and finds clashes with `lower(trim(name))`. The unique index backs that up.
- **The Library:** it already holds every card (`cards:list`), filters in the renderer (`libraryFilter.ts`), and takes a `flash` through the route. Its filters live in `App` state, which `setFilters` controls.
- **Other constraints:** IPC arguments are checked with zod tuples in `shared/ipc.ts`. No IPC call opens file dialogs yet.

## Goals / Non-Goals

**Goals:**
- One importer for CSV and Anki plain text, with parsing and planning kept pure, so they can be unit-tested without Electron or SQLite.
- The same code path computes the preview and performs the commit, so the two can't disagree.
- Importing many cards causes one renderer refresh, not one per card.

**Non-Goals:**
- Streaming or worker-thread parsing. The 5 MB / 5,000-row cap keeps synchronous parsing fast enough.
- Remembering column mappings between imports.
- Exporting from anywhere but the Library.

## Decisions

### D1. Parse in the main process; the renderer only reads the file
The renderer reads the picked file with `<input type="file">` and `File.text()`, then sends the string to:
- `cards:importPreview(text, options)`, which returns an `ImportPlan`
- `cards:import(text, options, mode)`, which commits and returns `{ imported, deckIds }`

`options` is `{ mapping?, hasHeader?, fallbackDeckId? }`. When `mapping` or `hasHeader` is omitted, the parser guesses them, and the preview reports the guess so the panel can show it in its controls.

**Why main, not the renderer:** dedupe and deck resolution need the database. Running the parse in main for both preview and commit means the commit re-plans against current data. That covers the spec's requirement to re-check duplicates and deck names written since the preview, with no extra code.

**Alternatives considered:**
- *Parse in the renderer and send rows.* That would ship two plan computations, or trust a renderer-built plan at commit time.
- *Main opens a dialog and reads the path.* The renderer would no longer hold the text, and the file would have to be re-read on every mapping change.

**Size limit:** the zod schema limits `text` to 5 MB of characters.

### D2. Module layout: pure core, thin service
`src/main/import/` holds four modules:

| Module | Does |
|---|---|
| `delimited.ts` | Strips the BOM, reads Anki `#key:value` headers, detects the delimiter, and parses rows with papaparse. |
| `clean.ts` | Converts HTML to plain text, drops sound and image references, and detects cloze notes. |
| `plan.ts` | `buildPlan(parsed, options, existing)`. Takes the existing `{deckName → id}` map and the normalized questions per deck, and returns the plan: rows to import with their resolved deck, skip counts by reason, invalid line numbers, decks to create, the media-removed count, the short-answer count, a sample of cards, the guessed mapping and a `needsFallback` flag. It performs no I/O. |
| `csv.ts` | `toCsv(rows)` for export. |

`CardService` gains:
- `previewImport`: loads `existing` from the repo, then calls the pure functions.
- `import`: builds the plan inside `repo.tx`, so the existing data it reads matches what it writes. It creates the decks, inserts the cards, and then, outside the transaction, schedules manual cards or bulk-enqueues the rest.

### D3. Papaparse for splitting; Anki headers handled before it
Quoted fields with embedded newlines, doubled quotes and delimiter guessing are easy to get subtly wrong, and papaparse is small, MIT-licensed and works on strings in Node.

**Anki headers:** the header lines (`#separator:tab`, `#html:true`, `#notetype column:1`, …) are consumed by our own loop first. The rest goes to papaparse:
- with `delimiter` set from `#separator`, or `delimitersToGuess: [',', ';', '\t']` when there's none
- with `header: false`, because header detection is ours

**Separator names:** Anki writes them as words: `tab`, `comma`, `semicolon`, `pipe`, `space`, `colon`. Both the word and the literal character are mapped.

**Alternative considered:** a hand-written RFC 4180 parser. It's about 60 lines, but delimiter guessing and edge cases would then be ours to maintain.

### D4. Column model
After headers are consumed, each row is an array of fields. Anki `#… column:N` values (1-based) mark metadata columns, and the remaining columns are note fields in order.

**Guessed mapping:**
1. Anki headers: question = the first note field, answer = the second, and deck = `#deck column`.
2. Otherwise, if the first row's fields include `question` or `front` and `answer` or `back` (case-insensitive, trimmed), that row is a header and supplies the mapping, with `deck` optional.
3. Otherwise there's no header: question = column 1 and answer = column 2.

**The user's mapping:** column indexes for question, answer and an optional deck, plus `hasHeader`. When given, it overrides the guess. Extra columns are ignored.

### D5. Cleaning rules
A field is cleaned as HTML when `#html:true` is set, or when it contains a tag that Anki or a rich-text editor actually writes (`b`, `br`, `div`, `span`, `img`, …). Matching only known tag names keeps `x<y and z>2` plain. Steps, in order:
1. Remove `[sound:…]`.
2. Remove `<img …>` (counted as media removed).
3. Turn `<br>`, `</div>`, `</p>` and `</li>` into `\n`.
4. Strip the remaining tags.
5. Decode entities: named entities for the common set (`nbsp amp lt gt quot apos`) plus numeric `&#…;` / `&#x…;`.
6. Turn non-breaking spaces into spaces.
7. Trim each line, collapse three or more newlines to two, and trim the field.

Plain fields (no HTML) only have `[sound:…]` removed, three or more newlines collapsed and the ends trimmed, so a literal `<` and indentation survive. Collapsing spaces and trimming each line follow HTML whitespace rules and apply only to HTML fields.

**Cloze detection** runs on the raw question before cleaning: a notetype containing "cloze" (case-insensitive), or `/\{\{c\d+::/`.

**No DOMParser:** it doesn't exist in Node, and adding jsdom for this is overkill. The regex approach is safe here because the output is plain text that's never rendered as HTML.

### D6. Dedupe key and deck key
- **Question key:** `question.toLowerCase().replace(/\s+/g, ' ').trim()`, scoped by target deck id, or by the lower-cased new-deck name for decks not yet created.
- **Deck key:** `lower(trim(name))`, the same rule as `Repo.deckName`. New decks are created through `repo.createDeck`, so a race with a deck created mid-import still raises `DeckNameTaken` and rolls back the transaction.

### D7. Two modes, no new status
- **Manual:** insert with `status='ready'` and `manual_marking=1` (a new `repo.createCard` option), then `scheduler.ensureScheduled`, inside the same transaction.
- **Generate:** insert as `queued`, then after the commit call `queue.enqueueMany(ids)`. That writes one job per card in a single transaction, emits one `cardsChanged` with a `null` id, and pumps the queue once.

**Why `enqueueMany`:** per-card `enqueue` would emit one event per card. Each event bumps `cardsVersion` and re-fetches `cards:list`, so a big import would mean a burst of refetches.

**Why enqueue outside the transaction:** if the queue started a job before the cards committed, it could read cards that might still roll back.

### D8. Export goes through main with a save dialog
`cards:export(cardIds)` does the following:
1. Loads the cards and deck names.
2. Opens `dialog.showSaveDialog`, with the default name `viva-recall-cards-YYYY-MM-DD.csv` and a CSV filter.
3. Writes `toCsv` output as UTF-8 with a BOM, so Excel opens accented text correctly. The importer already strips BOMs.
4. Returns `{ saved: boolean, count }`.

A cancelled dialog returns `saved: false`, and the renderer shows nothing.

Rows always quote fields that contain `"`, `,`, `\r` or `\n`, and use `\r\n` line endings, per RFC 4180.

**Why main:** Electron's renderer blob downloads go through `will-download` handling that this app doesn't set up. The save dialog is the native, expected path.

**The id list:** the renderer passes the ids of the shown cards, because filtering already lives in the renderer (`libraryFilter.ts`). Re-implementing those filters in main would duplicate them. The ids array is limited to 50,000 entries in zod.

### D9. Library UI
- **Header:** `[Import] [Export N cards…] [Manage decks]`. A single `panel: 'none' | 'import' | 'manage'` state replaces the `managing` boolean.
- **The import panel** has four steps, without separate pages:
  1. A file input.
  2. After a preview, the mapping controls: question, answer and deck column selects showing the column header or the first value, plus a "First row is a header" checkbox. Any change re-requests the preview.
  3. A fallback `DeckPicker` (single-select, creation enabled), shown when `needsFallback` is set.
  4. The summary, warnings, a sample table, and the two actions.
- **On success:** `setFilters({ deckIds, q: '', attentionOnly: false })`, then `nav({ name: 'library', flash })`.
- **Empty state:** the existing "No cards" branch for an unfiltered Library gains "Write cards" and "Import" buttons.

## Risks / Trade-offs

- **Anki header variants differ across versions.** Old exports have no headers, and some versions write `#separator:Tab`. → Separator names are matched case-insensitively, unknown `#` lines are ignored, and the user can fix the mapping by hand. Tests cover a headerless export and an export from 2.1.55 or later.
- **Regex HTML stripping can misread odd markup**, such as a `>` inside an attribute. → The output is never rendered as HTML, so the worst case is stray text in a card, which the user sees in the sample before importing.
- **A large "generate" import spends API budget and takes a long time** at concurrency 2. → The preview states the card count, the short-answer warning steers terse decks to manual, and cards remain usable through the existing queue and session views. Pausing the queue isn't in scope.
- **Sending up to 5 MB of text over IPC on every mapping change.** → It's local IPC, and the cap bounds it. Re-sending is simpler than caching parsed files in main between calls.
- **Dedupe on exact normalized text misses near-duplicates** ("What's ATP?" vs "What is ATP?"). → That's acceptable. The goal is safe re-imports of the same file, not fuzzy matching.

## Migration Plan

No schema change and no data migration. The feature is additive: rolling back removes the UI and IPC, and imported cards remain ordinary cards.
