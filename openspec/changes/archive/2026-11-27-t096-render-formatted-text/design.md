# Design

## Context

`src/shared/richText.ts` parses card source into blocks and inlines (see its module doc). Screens render card text
as plain strings: `.question` divs, `.answer-text` paragraphs (pre-wrap), the card page `h1`, and `ClozeText`, which
splits a passage at its gaps. The renderer CSP is `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src
'self' data:`. The window loads `out/renderer/index.html` from disk. T-097 (media store, merged in) supplies
`MediaImage` for the image node and edits the CSP's `img-src`.

## Goals / Non-Goals

**Goals:** one renderer component used by every card display; KaTeX bundled and offline; no HTML from card text;
formatted cloze passages; plain text in lists.

**Non-Goals:** editor previews or toolbars, real images (T-097), syntax highlighting, MathJax-style accessibility
beyond KaTeX's MathML, formatting in learner answers, appeal proposals or chat.

## Decisions

- **`RichText` component** (`components/RichText.tsx`): `<RichText text inline? className?/>`. Block mode renders a
  `div.rich-text` with `p`, `ul`/`ol`, `pre > code`; inline mode (headings, option buttons, the exam results line)
  renders a `span.rich-text` whose blocks are `span`s laid out as blocks by CSS, list items prefixed with "• " or
  "N. " as text, so only phrasing content goes inside `h1`/`button`. Nodes become React elements from text (React
  escapes it), so card HTML can never become markup. Alternatives: a Markdown library + sanitizer (rejected: a second
  reading of the source that can drift from the parser, and a sanitizer to trust).
- **Maths** goes through one function, `mathHtml(tex, display)`, calling `katex.renderToString` with
  `throwOnError:false, trust:false, strict:'ignore', maxSize:20, maxExpand:500, errorColor:'inherit'` and output
  `htmlAndMathml` (MathML gives screen readers the formula). Its string is the only `dangerouslySetInnerHTML` in the
  app. Sources longer than 5,000 characters are not passed to KaTeX. A KaTeX parse error comes back as
  `span.katex-error` (source text, message as `title`); a non-parse exception is caught and rendered by React as the
  same error span. Results are cached in a Map (insertion order, 500 entries) so re-renders don't re-typeset.
  Display maths is wrapped in `span.rt-math-display[role=math][aria-label=<source>]`.
- **Image node** is one small function `RichImage({alt, hash})` that returns T-097's `<MediaImage hash alt/>`
  (the image from `vr-media://m/<hash>`, or its "Missing image" placeholder). Until T-097 merged it drew an alt-text
  placeholder box; the merge swapped only that function and dropped T-097's `MediaText` stand-in.
- **Bundling**: `katex/dist/katex.min.css` is imported once in `main.tsx`; Vite copies the fonts to `out/renderer/
  assets` and rewrites their URLs (relative to the CSS), so they load from the app's own files under `'self'`. Vite
  would inline fonts under 4 KiB as `data:` URLs, which `default-src 'self'` (no `font-src data:`) blocks, so the
  renderer build sets `assetsInlineLimit` to never inline font files. The CSP is not changed.
- **Cloze**: `ClozeText` replaces each gap with a private-use placeholder (U+E000 + index), parses the whole passage
  with `parse`, and while rendering splits text nodes at placeholders, putting each gap back as its `parseInline`
  rendering (inside `<mark>` for this card's number). Code nodes put the gap text back literally (highlighted). A
  maths node whose source holds a placeholder renders as text `$…$` / `$$…$$` with the gaps put back literally.
  Image alts get the gap text. A passage that already contains a character of the placeholder range, or has more
  gaps than the range holds, falls back to parsing each fragment on its own. A cloze card's question is ordinary text
  (`[…]` in place of hidden gaps) and goes through `RichText` like any question.
- **Plain text** call sites use `toPlainText` (Library rows and their select labels, deck search snippets and
  titles, Study summary, import preview, exam review list and marking rows via `snippet(toPlainText(...))`).
- **Parser follow-ups**: the flanking check reads the whole code point before and after a delimiter run (a surrogate
  pair is one character; an emoji is a symbol, so it counts as punctuation for flanking); `LNode.depth` doc says a
  delimiter node set to the cap marks a span that hit the nesting cap; the long-input test gets `{ timeout: 60_000 }`
  and a 20 s budget.

## Risks / Trade-offs

- [Existing plain cards look different, e.g. `$` pairs become maths] → accepted in the parser change; source unchanged.
- [KaTeX adds ~270 KB JS and ~1 MB fonts (woff2, woff, ttf all copied)] → local app; only woff2 is fetched.
- [Placeholder characters in a passage] → detected; falls back to per-fragment formatting.
- [Typesetting cost on long lists] → lists use plain text; cards show one at a time; cache.

## Migration Plan

None: display only. Rollback is reverting the change.
