# Tasks

## 1. Setup

- [x] 1.1 Add `papaparse` and `@types/papaparse`, run `npm run licenses` to regenerate `THIRD_PARTY_NOTICES.md`, and verify `npm run licenses:check` and `npm run typecheck` pass

## 2. Parsing and cleaning (pure)

- [x] 2.1 Implement `src/main/import/delimited.ts`:
  - strip the BOM
  - read the Anki `#` headers (separator words and characters, `html`, `columns`, notetype, deck, tags and guid columns) and ignore unknown ones
  - detect the delimiter from comma, semicolon and tab
  - parse quoted multi-line fields with papaparse
  - enforce the 5 MB / 5,000-row caps with the spec's message

  Verify with `delimited.test.ts` covering:
  - an Excel BOM CSV
  - a semicolon file
  - a multi-line quoted answer with doubled quotes
  - a headerless Anki export
  - a 2.1.55+ Anki export with `#separator:tab` / `#deck column` / `#notetype column`
  - the row cap
- [x] 2.2 Implement `src/main/import/clean.ts`:
  - HTML to plain text, per design D5
  - sound and image removal, with a media-removed flag
  - plain fields left as-is apart from trimming
  - cloze detection on the raw question or notetype

  Verify with `clean.test.ts` using the spec's scenarios: the Anki HTML answer, the image in a question, an image-only question, a literal `<` in a plain field, and `{{c1::…}}`.

## 3. Import plan (pure)

- [ ] 3.1 Implement `src/main/import/plan.ts` `buildPlan(parsed, options, existing)`:
  - mapping guess (Anki headers, then the header-name match, then columns 1 and 2) and user overrides
  - deck resolution by `lower(trim)`, keeping `::` paths whole, with `needsFallback`
  - skip reasons (invalid with line numbers, cloze, duplicate in deck, duplicate in file)
  - the decks to create, media-removed and short-answer (≤ 2 words) counts, and a sample

  Verify with `plan.test.ts` covering:
  - `Deck,Front,Back` headers
  - remapped columns
  - " biology " matching "Biology"
  - a new "Biology::Cells"
  - the same question in two decks
  - re-importing the same file, giving 0 to import
  - the 312 → 283 / 23 cloze / 6 duplicates preview
  - the short-answer count

## 4. Writing imported cards

- [ ] 4.1 Extend `Repo.createCard` with an optional `{ status, manualMarking }`, and add `GenerationQueue.enqueueMany(ids)`, which writes all jobs in one transaction, emits a single `cardsChanged(null)` and pumps once. Verify with a test that 100 enqueued ids create 100 queued jobs and fire `onChange` once.
- [ ] 4.2 Add `CardService.previewImport(text, options)` and `CardService.import(text, options, mode)`:
  - re-plan inside `repo.tx`
  - create decks with `repo.createDeck`
  - manual mode: insert cards `ready` with manual marking on, and `ensureScheduled` them
  - generate mode: insert cards `queued`, then `enqueueMany` after the commit
  - return `{ imported, deckIds }`

  Verify with tests:
  - a manual import gives `ready`, manual and due cards, with the fake LLM never called
  - a generate import gives queued jobs at the configured concurrency
  - a forced failure on a later insert leaves no cards or decks
  - turning manual off on an imported card enqueues it
  - a duplicate added between the preview and the import is skipped at commit

## 5. Export

- [ ] 5.1 Implement `src/main/import/csv.ts` `toCsv(rows)`: a `deck,question,answer` header, RFC 4180 quoting, `\r\n` line endings, and a leading BOM. Verify with a round-trip test: export 40 cards from two decks, parse and plan the output against an empty database, and get the same decks, questions and answers.
- [ ] 5.2 Add `CardService.exportCsv(cardIds)` (load the cards and deck names, then `toCsv`) and a main-side save step using `dialog.showSaveDialog` with the default name `viva-recall-cards-YYYY-MM-DD.csv`. Return `{ saved, count }`, with `saved: false` on cancel. Verify the service with a unit test, and the dialog by hand in `npm run dev`.

## 6. IPC

- [ ] 6.1 Add `cards:importPreview`, `cards:import` and `cards:export` to `shared/ipc.ts`, with zod limits (text ≤ 5 MB, mapping indexes, mode enum, ≤ 50,000 ids), plus their handlers in `main/ipc.ts`, the preload typings and the shared `ImportPlan` / `ImportOptions` types. Verify with `npm run typecheck`, and with a handler test that an over-limit text is rejected by validation.

## 7. Library UI

- [ ] 7.1 Replace `managing` with a single `panel` state, and add the header buttons `[Import] [Export N cards…] [Manage decks]`. Export passes the shown card ids, is disabled when nothing is shown, and does nothing visible on cancel. Verify in `npm run dev`: opening Import closes Manage decks, and the Export count tracks the filters.
- [ ] 7.2 Build the import panel:
  - a file input (`.csv,.tsv,.txt`) that reads with `File.text()`
  - the preview summary, skip reasons with invalid line numbers, decks to create, the media-removed note, the short-answer warning and the sample table
  - mapping selects and a "First row is a header" checkbox, which re-request the preview
  - a fallback deck picker (creation enabled) when `needsFallback` is set, with both actions disabled until a deck is chosen
  - errors shown with `ErrorNotice`, and the preview kept open on failure

  Verify by hand with a sample Anki `.txt` export and an Excel CSV.
- [ ] 7.3 On a successful import: close the panel, `setFilters({ deckIds, q: '', attentionOnly: false })`, and navigate to the Library with the flash "Imported N cards · checks are being generated" or "Imported N cards · marked manually". Add Write cards and Import buttons to the empty unfiltered Library. Verify in `npm run dev`, against the `library` delta scenarios.
- [ ] 7.4 Update the README's "Decks and the Library" section to cover import (CSV and Anki plain text, the two modes, what is skipped) and export (shown cards, CSV format). Verify the described steps match the app.

## 8. Integration check

- [ ] 8.1 Run `npm test` and `npm run typecheck`. Then, in `npm run dev`:
  - import an Anki export with cloze notes and HTML as manual, and study one card
  - re-import the same file and see 0 cards to import
  - export the filtered Library
  - import the export into a fresh profile, and see the same decks and cards
- [ ] 8.2 Run `openspec validate card-import-export --strict` and verify it passes

## Workflow follow-up

- Sync the delta specs and archive the change once implementation is verified.
