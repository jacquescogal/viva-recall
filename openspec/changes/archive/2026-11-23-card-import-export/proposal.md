# Proposal

## Why

People moving off Anki arrive with hundreds of cards already written, and the only way into Viva Recall today is typing each one on Write cards. Without an import, switching means starting from zero. Without an export, cards written here can't leave, which makes people hesitant to put work in.

## What Changes

- Add **Import** to the Library header, next to "Manage decks". It opens an inline panel, and only one of the two panels is open at a time.
- Read two formats with one importer: CSV (comma, semicolon or tab, with or without a header row) and Anki's "Notes in Plain Text" `.txt` export, including its `#separator`, `#html`, `#columns`, `#deck column` and `#notetype column` header lines.
- Map columns to question, answer and an optional deck. Guess the mapping from header names or Anki headers, and let the user change it.
- Clean Anki fields to plain text: turn line-break tags into newlines, strip other HTML, decode entities, and drop `[sound:…]` and images.
- Before anything is written, show a preview with counts of rows to import and rows skipped, by reason: invalid, cloze note, duplicate of a card already in the target deck, or duplicate within the file. Also show how many answers are only one or two words long, and warn that auto-marking is likely to flag them.
- Give two ways to finish:
  - **Import as manual**: cards become `ready` and manually marked, are scheduled, and are studyable at once without generating checks.
  - **Import & generate checks**: cards are queued for generation like newly written cards.
  - Nothing is queued until the user picks one of these.
- Use the deck column when present, keeping Anki's `Parent::Child` path as the deck name. Create missing decks under the existing unique-name rule. Rows without a deck go to a fallback deck chosen with the deck picker.
- Write all rows and any new decks in one transaction. A failure imports nothing.
- After an import, the Library selects the imported decks, clears the search and attention filters, and shows a flash with the count and mode.
- Add **Export** to the Library header. It saves the cards the Library is currently showing (deck, search and attention filters) as a UTF-8 CSV with a `deck,question,answer` header, and the button names the count.
- When the Library has no cards, its empty state offers Import alongside Write cards.
- Not included: Anki `.apkg` packages, cloze conversion, media, tags, and exporting checks, schedules or review history.

## Capabilities

### New Capabilities

- `card-import-export`: reading CSV and Anki plain-text files into cards (parsing, column mapping, cleaning, skip rules, preview, the manual and generate modes, deck resolution, atomic commit), and writing cards out as CSV.

### Modified Capabilities

- `library`:
  - **Library card list** gains Import and Export controls in the header, and an empty state that offers Import.
  - **Flash message** is also shown after an import.
  - A new requirement covers selecting the imported decks after an import.

## Impact

- **Main process**:
  - a pure import parser and planner (parse, map, clean, classify), unit-tested without Electron
  - `CardService` gains a bulk import that inserts cards and decks in one `Repo.tx`, and then schedules manual cards or enqueues generation
  - `GenerationQueue` gains a bulk enqueue that notifies the renderer once
  - CSV export writes through Electron's save dialog
- **IPC**: new `cards:importPreview(text, options)`, `cards:import(text, options, mode)` and `cards:export(cardIds)`. The renderer reads the chosen file as text and sends it, so no open dialog is needed.
- **Renderer**: Library header buttons, an import panel (file input, column mapping, fallback deck picker, preview, the two actions), the post-import filter preset and flash, and the empty-state prompt.
- **DB**: no schema change. Imported cards use the existing statuses and the `manual_marking` flag.
- **Dependencies**: adds `papaparse` (MIT) for quote-aware delimited parsing. `THIRD_PARTY_NOTICES.md` is regenerated.
- **Docs**: the README's "Decks and the Library" section describes import and export.
