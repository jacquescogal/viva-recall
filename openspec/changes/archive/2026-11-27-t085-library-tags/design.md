# Design

## Context

The card-tags engine stores tags in `card_tags`, returns them sorted on every `Card`, and exposes `cards:setTags`, `cards:addTags`, `cards:removeTags` and `tags:list`. The Library keeps its filters in `App` state (`LibraryFilters`), clears the selection when `filtersKey` changes, and has bulk actions (Move to…, Suspend, Unsuspend, Bury) in the toolbar's selection area.

## Decisions

### Filter state
`LibraryFilters` gains `tag: string | null` (null = any tag); `EMPTY_FILTERS` sets it to null. `filterCards` keeps a card when any of its tags is `sameTag` as the filter. `filtersKey` includes it (selection cleared on change), `searching` counts it as narrowing (sections read "N of M"), and `clearSearch` resets it, like Suspended only and Leeches only. Persistence comes for free from the filters living in `App`.

### Filter control
A native `<select>` labelled "Tag" in the toolbar: "Any tag", then `tags:list` entries as `tag (count)`. `tags:list` is reloaded on `cardsVersion`, which the main process bumps (cards-changed) after every tag edit, so counts follow bulk edits. If the chosen tag is no longer listed it stays as an option with count 0, so the select shows the real filter state. A native select is fully keyboard operable and draws natively in forced colours.

### Chips
Each row's question cell gets a `.tag-chips` line of `<span class="tag-chip">` elements, preceded by visually hidden "Tags:" for screen readers. They are not focusable; the row's click still opens the card.

### Bulk panels
"Add tag" and "Remove tag" buttons sit after "Move to…". They stay rendered while their panel is open (unlike Move to…, which the picker replaces), so `useInlinePanel` records each as its trigger and returns focus to it on Esc or after success. Each trigger has its own `useInlinePanel` hook; the one panel element under the toolbar takes the active hook's ref, keyed by mode so switching resets the text.

The panel is a small form: a text field (with a datalist of suggestions: every tag for Add, the selected cards' tags for Remove), an apply button and Cancel. Submit (Enter) parses the text with `parseTags` (Add: the per-card limit; Remove: no limit) and shows `tagProblem`-style errors inline; server errors (e.g. a card would exceed 20 tags) also show in the panel. On success the panel closes and `nav({ name: 'library', flash })` announces e.g. "Added “exam-2” to 3 cards". The selection is kept so the trigger stays enabled. If the edited cards leave the view (the selection then empties and the trigger is disabled), focus that ended up nowhere moves to the flash as a landing spot.

### Repository batching (carry-over c, d)
New batch helpers in `Repo`: `tagsOfCards(ids)` (one statement, a map of id → stored tags), `replaceTagsOn(ids, tags)`, `insertTagsOn(ids, tags)` and `deleteTagsFrom(ids, tags)`. Each prepares its statements once and uses one `now()` for every card; insert and delete return the ids whose rows changed (from `run().changes`) and only touch those cards' `updated_at`. The per-card helpers (`cardTags`, `replaceCardTags`, `insertCardTags`, `deleteCardTags`) keep their signatures and delegate to the batch versions, so other callers (tag import) keep working. `TagService.addTags`/`removeTags` call `onChange(null)` only when some card changed.

## Risks / Trade-offs

- Keeping the selection after a tag edit differs from the other bulk actions; it is needed for the "focus returns to the trigger" rule and is handy for several tag edits in a row.
- `tags:list` counts are library-wide; a per-deck count would need a new channel and is out of scope.
