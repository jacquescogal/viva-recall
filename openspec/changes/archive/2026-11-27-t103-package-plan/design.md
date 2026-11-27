# Design

## Context

`readPackage` (T-101) yields `PackageContents`: note types with field names and templates, decks with `::` paths,
notes with a guid, fields still in the package's HTML and tags, cards with ordinal, queue and scheduling state, the
review log, and media with lazy, bounded `read()`. The CSV/text planner (`src/main/import/plan.ts`) already resolves
`::` deck paths against existing decks, cleans tags with `rowTags`, and detects duplicates by `questionKey` and cloze
passage. The shared formatting parser (`src/shared/richText.ts`) defines what card text means. T-102 is changing the
reader in parallel, so `PackageContents` is treated as a fixed input.

## Goals / Non-Goals

**Goals:** a pure, synchronous planner usable for every preview refresh and for the commit; a markup converter whose
output is always valid formatting source; enough identity per planned card for review history (T-104).

**Non-Goals:** storing anything, IPC, the preview screen, replaying review history (T-104), one card per cloze
passage (T-106).

## Decisions

1. **Two steps: inspect images, then plan.** `inspectPackageMedia(contents)` (async, `package/media.ts`) reads only
   images that some note field references (`imageSources`), skips ones whose declared size is over `MEDIA_MAX_BYTES`
   without reading them, sniffs the type with `sniffImage` and hashes the bytes with SHA-256. Its
   result is a name -> `{ hash, mime, … } | { skip: reason }` map. `buildPackagePlan(contents, options, existing,
   media)` is synchronous and cheap, so changing a mapping re-plans without re-reading images.
   - Alternative: placeholder `media:<pending name>` references swapped for hashes at commit. Rejected: such text is
     not valid formatting source (the parser reads it as literal text), so the plan could not be checked by the
     parser, and size/type checks need the bytes anyway. T-104 re-reads each listed image and `MediaService.add`
     re-derives the same hash.
2. **`htmlToSource` is a small tokenizer, not regex substitution.** It walks the field once: `\(`/`\[` maths spans,
   tags, and text. Text is entity-decoded *after* tokenizing (so `&lt;b&gt;` stays literal) and HTML whitespace is
   collapsed. Output is built from items: text (escaped with `escapeText`), bold/italic spans (reopened on each new
   line, surrounding whitespace moved outside the markers), maths, images and line/list-item breaks. `<script>` and
   `<style>` contents are dropped. Sounds are removed first and counted.
3. **Parser round-trip check with fallback.** After building a field, its expected plain text (text, maths source,
   `[image]` for images, `- ` for items) is compared with `toPlainText(output)` (whitespace/blank-line runs
   normalised). If they differ (bold inside a word, `$x$5`, emphasis the parser won't pair) the field is rebuilt
   without bold/italic, then without maths (its source kept as escaped text). Images and plain text never fail, so
   the last level always passes. This is the "checked with the parser" step: no planned text can show a stray marker.
4. **`escapeText` escapes a fixed set.** Backslash, backtick, `*`, `_`, `$` everywhere, `!` before `[`, and a
   line-start `- ` or `N. ` marker. Escaping any ASCII punctuation is safe in the parser, so over-escaping is harmless;
   the set is kept small so stored text stays readable. Round-trip: `toPlainText(escapeText(x)) === x` for text
   without blank-line runs, whitespace-only lines or edge newlines (which the paragraph rules normalise anyway).
5. **Deck resolution is shared.** The level-by-level walk inside `buildPlan` is extracted to `createDeckResolver` in
   `plan.ts` with identical behaviour, and the package planner uses it with `deckLevels(name)`. A card's deck is
   `originalDeckId || deckId`; a note goes in the deck of its lowest kept ordinal. A deck id missing from the package
   falls back like a CSV row without a deck.
6. **Cloze in one function.** `planClozeNote` maps the passage/extra, validates with `validateNoteFields('cloze')`
   and makes one planned card per gap number (`parseCloze`), matched to package cards by `ord + 1`. Package cards
   whose gap number is not in the passage are counted (`clozeNoGap`). T-106 replaces only this function to make one
   card per passage.
7. **Card identity.** Each planned card carries `source: { guid, cardId, ord, queue, type, ivl, due, reps, lapses }`
   (null for a cloze gap no package card matches) and its review entries, grouped by card id in log order. The plan
   also exposes `createdAt` and `schedulerVersion` from the contents so T-104 can interpret `due` and `ease`.
8. **Card limit.** After planning, more than `PACKAGE_IMPORT_MAX_CARDS` (50,000) planned cards throws a
   `PackageError('too_many_cards')` with the count and limit. The planned count, not the package's, decides: cloze
   notes may make more or fewer cards than the package holds, and skipped notes make none.
9. **`sniffImage` moves to `src/shared/media.ts`.** The package reader's modules must not import from `services/`
   (a test enforces this), so the pure signature check moves to the shared media module and the media service
   re-exports it unchanged.
10. **Types.** The preview-facing summary (`PackageImportPlan`, `PackageFieldMapping`, `PackageImportOptions`, sample
   and per-note-type summary) is added to `src/shared/types.ts`; the full plan with notes, cards and images stays in
   main (`FullPackagePlan`).

## Risks / Trade-offs

- [A field with formatting the parser can't express loses all its bold/italic] → only that field; text is kept and the
  case is rare (formatting inside a word).
- [Escapes inside cloze gaps would end up in the hidden text, the cloze card's answer, e.g. `a\*b`] → after
  rendering, escapes are dropped inside each gap whose text and hint parse to the same inline tree without them,
  and the whole field is re-checked; a gap that would read differently unescaped (e.g. `$x$`) keeps its escapes.
- [Inspecting images reads every referenced image once before the preview] → bounded by the package limits and only
  referenced images are read; each is at most 5 MB in memory at a time.
- [Template 1 without template 0 is read as the reverse direction] → recorded as an assumption; such notes are rare.
