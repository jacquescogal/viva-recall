# Proposal

## Why

Cards can carry tags (the card-tags engine), but the Library neither shows them nor lets the learner use them: there is no way to see which cards are tagged, list the cards with a tag across decks, or tag a selection of cards at once. The engine's bulk edits also prepare statements and stamp a time per card, which is wasteful for the large selections the Library makes possible.

## What Changes

- Library rows show each card's tags as small text chips under the question (not Tab stops).
- The Library toolbar gets a "Tag" filter: a native select listing every tag in use with its card count, plus "Any tag". It matches case-insensitively, combines with the current deck and the other filters, counts "N of M" like a search, clears the selection when changed, is kept while the app is open, resets on restart and is turned off by "Clear search".
- Selected cards get "Add tag" and "Remove tag" bulk actions. Each opens an inline panel with a tag text field (focus moves into it); Enter applies, Esc closes with focus back on the trigger; success closes the panel, announces the result in the flash and returns focus to the trigger. Invalid tag text is reported inline.
- Tag edits that change no card's tags leave cards untouched and send no cards-changed notice.
- The repository's tag helpers get batch versions that prepare each statement once per request and stamp one time for all cards; the per-card helpers stay, built on them.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `library`: tag chips on rows, the tag filter, bulk Add tag / Remove tag.
- `card-tags`: tag edits that change nothing do not touch cards or notify views.

## Impact

- `src/renderer/src/libraryFilter.ts` (`LibraryFilters.tag`), `src/renderer/src/deckPane.ts` (`searching`, `clearSearch`), `src/renderer/src/librarySelection.ts` (filters key, flash text), `src/renderer/src/screens/Library.tsx`, `src/renderer/src/styles.css` (own section).
- `src/main/db/repo.ts` (batch tag helpers), `src/main/services/tags.ts`.
- `src/main/e2e/seed.ts` (fixture `tags`), `e2e/fixture.json` (tagged cards), `e2e/run.mjs` (tag filter and bulk-tag screenshots, keyboard-only bulk Add tag in the walkthrough).
- No new IPC channels, no migration, no new global keys.

## Assumptions

- After a bulk tag edit the selection is kept (unlike Move, Suspend and Bury), so the trigger stays enabled, focus can return to it, and the learner can add or remove another tag on the same cards. If the cards drop out of view (e.g. removing the tag the filter shows), focus moves to the flash instead.
- The tag filter's list comes from `tags:list`, which counts cards in every deck (archived included); the counts are therefore library-wide, not per current deck. A filtered tag that no card carries any more stays selectable as "(0)" until changed, so the select never silently shows another value.
- The tag field accepts several whitespace-separated tags at once (it is parsed with `parseTags`); the flash names them all.
- Remove tag offers the selected cards' tags as suggestions (a datalist) and Add tag offers every tag in use; both still accept any typed text.
- Optional carry-over (d) is done: add and remove skip cards whose tags do not change (no `updated_at` touch) and send no cards-changed notice when no card changed. Setting tags still always touches the cards.
