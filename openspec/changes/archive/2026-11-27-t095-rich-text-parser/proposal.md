# Proposal

## Why

Card text is plain today: it is shown as written (pre-wrap), so a learner cannot mark a word bold, write a formula or
attach a picture. The S-021 sprint adds formatting, maths and images to cards. Every part of that work (the renderer,
the editors, the media store, the marker's view of a card, deck package import) needs one agreed reading of the
source text and one agreed image reference format. This change defines that reading as a pure, shared parser.

## What Changes

- New pure module `src/shared/richText.ts`, usable from the main process and the renderer, that parses card source
  text into a typed tree:
  - blocks: paragraphs (a single newline is a hard line break; blank lines separate paragraphs), fenced code blocks,
    `- ` bulleted lists and `1. ` numbered lists (one line per item, no nesting);
  - inlines: text, line breaks, `**bold**`, `*italic*` / `_italic_` (delimiters must flank a word and may not sit
    inside one, so `2*3*4` stays text), `` `code` ``, inline maths `$…$` and display maths `$$…$$` (no space just
    inside a `$` pair, and a closing `$` may not be followed by a digit, so `$5 and $10` stays text), backslash
    escapes of ASCII punctuation, and image references `![alt](media:<64 lowercase hex>)`.
  - Anything else, including `<tag>`, stays literal text. Raw HTML is never parsed.
- `parseInline(fragment)` parses one inline fragment (for example the text between or inside cloze gaps).
- `toPlainText(text)` for list rows, snippets and search display: markers removed, maths shown as its source, images
  as `[image: alt]` (or `[image]`).
- `toModelText(text)`: the source unchanged except that each image reference becomes `[Image: alt]` (or `[Image]`).
- `mediaRefs(text)`: the image hashes the text references, once each, in order.
- `mediaRef(hash, alt)`, `isMediaHash(hash)` and `MEDIA_REF` define the reference format for the editors, the media
  store and package import.
- The parser never throws and runs in time linear in the input length; unmatched markers fall back to literal text.
- Cloze gap syntax `{{cN::…}}` contains no formatting markers, so it passes through the parser as text.

Nothing renders the tree yet; the card renderer (T-096) and the other S-021 tasks consume it.

## Capabilities

### New Capabilities

- `card-formatting`: how card source text is read as formatted text (emphasis, code, lists, maths, image
  references), and the plain-text and model-text views derived from it.

### Modified Capabilities

(none)

## Impact

- New: `src/shared/richText.ts`, `src/shared/richText.test.ts`. No existing code changes, no new dependency, no
  migration.

## Assumptions

- Blank lines separate paragraphs, and several blank lines in a row count as one paragraph break (the renderer shows
  a paragraph gap); a single newline is kept as a line break, as pre-wrap does today.
- Emphasis may not open or close inside a word, for `*` as well as `_` (so `2*3*4` and `snake_case_name` stay text).
  The cost is that `un**believ**able` is not bold; a learner can write `**unbelievable**`.
- A list item is one line. A following line that is not an item ends the list (no lazy continuation, no nesting;
  leading spaces before `- ` are ignored). A numbered list starts only at `1. `, so a card beginning
  "1066. Battle of Hastings" stays text; later items continue the list whatever their number. Numbers use `N.`
  (not `N)`), and a list may follow a paragraph line directly.
- Existing cards were written as plain text, and a few will now look different:
  - dollars that pair under the dollar rules become maths: "cost $3, tax $4$" shows "cost " then the maths
    "3, tax $4" (the `$` before "4" follows a space, so only the last `$` can close). Prices like "$5 and $10"
    stay text;
  - lines starting with `- ` or `1. `, including ones with leading spaces before the `- `, become list items;
  - several blank lines in a row collapse into one paragraph gap;
  - `*`, `_` and backticks around words become italic or code, and a backslash before punctuation disappears.
  The source text is unchanged, so a learner can escape a marker (`\$`, `\*`, `\-`) to get the old look back.
- A fenced code block opens with a line of three or more backticks (optional language word) and closes with the
  next line of exactly the same number of backticks. An unclosed fence is ordinary text.
- An image hash must be 64 lowercase hex characters; uppercase or any other length is not a reference and stays
  text. Alt text is one line without unescaped brackets; `\]` and other punctuation escapes are allowed in it.
- Display maths `$$…$$` is an inline node marked `display` (it may span single newlines within a paragraph); the
  renderer decides how a paragraph holding only display maths is laid out. An unclosed `$$` is literal text.
- Plain text keeps list markers (`- `, `N. `) so snippets stay readable, and joins blocks with a blank line.
- Nesting of bold/italic is capped at 32 levels; markers beyond the cap stay literal, so every tree walk stays shallow.
