# Design

## Context

Card text is stored and shown as plain strings. Cloze passages (`src/shared/cloze.ts`) mark gaps as `{{cN::…}}`,
and `ClozeText` splits a passage into the text between gaps and each gap's text. S-021 adds a renderer (T-096),
a media store (T-097), editors and deck package import (T-101..T-103), all of which need the same reading of the
source and the same image reference format. This module is pure TypeScript in `src/shared/`, so both processes use it.

## Goals / Non-Goals

**Goals:** one typed tree for the renderer; plain-text and model-text views; the image reference format; a parser
that never throws and is linear-time; a fragment parser for cloze gaps.

**Non-Goals:** rendering (T-096), KaTeX, storing media, editing helpers beyond building a reference, nested lists,
links, headings, tables, raw HTML.

## Decisions

- **Hand-written two-level parser, no dependency.** A block pass splits lines into paragraphs, lists and fenced
  code; an inline pass reads one range of the source. A Markdown library would bring HTML handling, links and rules
  we must then switch off, plus a second maths plug-in; a 600-line parser with exactly our rules is easier to prove
  total and linear.
- **Tree shape.** `parse(text): RichBlock[]` where a block is `paragraph` (inlines), `list` (`ordered`, `start`,
  `items: RichInline[][]`) or `code_block` (`lang`, `text`). Inlines are `text`, `break`, `strong`, `em`, `code`,
  `math` (`tex`, `display`) and `image` (`alt`, `hash`). Adjacent text is merged, so trees are easy to compare.
  Source offsets are not part of the tree; `toModelText` uses an internal collector of image spans.
- **Emphasis** follows the delimiter-run algorithm (left/right flanking runs, a linked list of nodes, a delimiter
  stack, per-kind "openers bottom" and the rule of three) so matching is linear. The underscore rule (no open or
  close inside a word) is applied to `*` too, which keeps `2*3*4` as text. Nesting is capped at 32: a match that
  would exceed it turns its delimiters into text, which also bounds recursion in every consumer.
- **Code spans**: an opening run of k backticks closes at the next run of exactly k. Runs are indexed once per inline
  range by length with forward-only pointers, so failed openers cost O(1) each.
- **Maths**: a single right-to-left pass per range (only when the range has a `$`) computes, for every position, the
  next valid inline closer and the next unescaped `$$`. Openers are then O(1). Escape status comes from one
  left-to-right pass. Maths source is kept raw (escapes included) for KaTeX. An unpaired `$$` gives one literal
  `$` and the next `$` is tried again as inline maths, so `$$x$` reads as `$` and the maths `x`.
- **Fences**: a right-to-left pass over lines maps each fence line to the next fence line with the same backtick
  count, so an unclosed fence is detected in O(1) and becomes paragraph text.
- **Images**: `![` scans the alt text up to the first unescaped `[`, `]` or newline, so scans never overlap; then
  `(media:` + 64 lowercase hex + `)`. `MEDIA_REF` (non-global regex) and `mediaRef(hash, alt)` (escapes `\`, `[`,
  `]` in the alt and drops newlines) define the format for other modules. `MEDIA_REF` is purely textual: it also
  matches references the parser rejects (after an escaped `!`, in code or maths), so finding the media a text
  really uses (the media store's orphan sweep, import) must go through `mediaRefs`.
- **Totality**: the code avoids throwing paths by construction (no recursion over input, bounded tree depth); a
  final try/catch returns the input as one text paragraph if a bug ever slipped through.
- **Cloze**: gap syntax has no markers, so it is text. For T-096, `parseInline(fragment)` parses the text between
  or inside gaps. Formatting that spans a gap boundary can instead be handled by replacing each gap with a
  private-use placeholder character, parsing the whole passage, and substituting the gaps back into the text nodes.

## Risks / Trade-offs

- [No intraword emphasis] → documented; `**whole words**` works.
- [Display maths is inline, not a block] → the renderer can lay out a paragraph that holds only display maths as a
  block; this keeps `$$` inside a sentence working too.
- [Extra blank lines collapse] → a paragraph gap is shown instead; source is unchanged.
