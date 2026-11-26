## Context

The deck panel is 240px wide. T-041 kept the snippet on one line (`white-space: nowrap; text-overflow: ellipsis`)
and cut the lead to 10 characters so the `<mark>` was never clipped. That made questions unrecognisable.

## Goals / Non-Goals

**Goals:** recognisable snippets with the highlight fully visible; no misleading "No decks match".
**Non-Goals:** changing card search matching, grouping or limits.

## Decisions

- **Two-line clamp in CSS.** `.deck-nav-card-q` and `.deck-nav-card-note` use `display: -webkit-box;
  -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere`. Electron is
  Chromium, so the prefixed clamp is supported. `overflow-wrap: anywhere` keeps a long unbroken word from pushing
  the mark off the right edge.
- **Snippet budget in characters.** `textSnippet(text, query, lead = 40, trail = 80, fit = 52)`: when the match ends
  within `fit` characters the text starts at its beginning; otherwise the lead is `min(lead, fit - 1 - match length)`
  (at least 10), word-aligned as before. The trail is longer than two lines can show; the CSS clamp does the visible
  cut. A character budget is cheap and testable; measuring text in the renderer would be exact but needs layout.
- **Empty state** depends on both results: deck rows empty and card results answered with no hits and none more.

## Risks / Trade-offs

- Wide glyphs (CJK, emoji) take more width per character, so a 52-character fit may wrap onto a third line and be
  clamped. The e2e check covers the Latin fixture; for wide text the mark may land in the clamped part in rare cases.
