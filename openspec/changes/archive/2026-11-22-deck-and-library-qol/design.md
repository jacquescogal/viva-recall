## Context

The Library, Write cards and Study screens each pick decks differently:
- **Library:** sidebar buttons, one deck at a time.
- **Write cards:** a `<select>`.
- **Study:** a checkbox list.

Decks are `{id, name, created_at}` with no uniqueness rule, and the IPC only lists and creates them. The repair chat renders inline between the card header and the tab bar. `cards:list` already returns every card, and the renderer refreshes on the `cardsChanged` event, so a card's status updates live wherever it is shown. `Repo.tx` wraps `db.transaction`, which nests through savepoints, so `deleteCard` can run inside a larger transaction.

## Goals / Non-Goals

**Goals:**
- One deck picker used in all three places.
- Unique deck names, enforced in the database.
- Rename and delete decks without losing card history by accident.
- A searchable, multi-deck Library whose filters persist while the app is open.
- A repair pane docked to the right, and a successful Apply that sends the user to the Library.

**Non-Goals:**
- Updating the regression bank when the user chooses "Apply anyway" (a separate change).
- Full-text search in SQLite.
- Nested decks or deck tags.
- Persisting Library filters across restarts.

## Decisions

### D1. Uniqueness: an expression index plus a check before writing
- **Migration 3** dedupes existing names, oldest first. A later duplicate becomes `Name (2)`, `Name (3)`, and so on, skipping any suffix already taken. It also trims every name. It then runs `CREATE UNIQUE INDEX decks_name_unique ON decks(lower(trim(name)))`.
- **Repo:** `createDeck` and `renameDeck` trim the name. Each first looks for an existing deck with `lower(trim(name)) = lower(?)` (excluding the deck's own id for rename) and throws `DeckNameTaken` with the existing deck's name. A `SQLITE_CONSTRAINT_UNIQUE` error is also mapped to the same error, as a backstop.
- **Why both:** the index guarantees the rule, and the check before writing produces the readable message.
- **Limitation:** SQLite's `lower()` only folds ASCII. For a personal study app, a duplicate that differs only in non-ASCII case is acceptable.

### D2. Deleting a deck is one repo method with two modes
`deleteDeck(id, { moveTo?: string })` runs inside one `tx`:
- **With `moveTo`:** it verifies the target deck exists and is a different deck, runs `UPDATE cards SET deck_id = ?`, then deletes the deck.
- **Without it:** it calls `deleteCard` for each card, which unhooks marks, appeals, check sets and repair sessions in dependency order, then deletes the deck.

The deck-to-cards `ON DELETE CASCADE` is never relied on. It would hit the same cross-references among a card's history tables that `deleteCard` already handles by hand.

**Typed-name confirmation is a renderer concern.** The IPC takes an explicit mode: `decks:delete(id, {mode:'move', to} | {mode:'delete_cards'})`. A call without a mode fails if the deck has cards.

### D3. IPC additions
- `decks:rename(id, name)`
- `decks:delete(id, opts)`
- `decks:stats()`, which returns `Record<deckId, {cards, due}>` and replaces `decks:dueCounts` (callers migrated)
- `decks:create` is unchanged, except that it can now throw `DeckNameTaken`

All of these emit `cardsChanged` (with no id), so lists refresh. Errors reach the renderer as normal rejected calls, shown by `ErrorNotice`.

### D4. `DeckPicker`: a combobox component, no new dependency

```
<DeckPicker mode="single"|"multi" value onChange
            create?: boolean  showDue?: boolean  placeholder />
```

- **Behaviour:**
  - A button shows the current selection: chips in multi mode, the deck name in single mode, or "All decks" when empty in multi mode.
  - Clicking it opens a popover with a search box (autofocused) and the filtered list.
  - Multi mode shows a checkbox per row, plus "Clear" and "Select shown" actions.
  - Typing filters the list. Arrow keys move the highlight, Enter toggles or chooses, Escape or a click outside closes.
- **Create row:** shown when `create` is on and the trimmed query has no case-insensitive match. Choosing it calls `decks:create`, then selects the new deck. A `DeckNameTaken` error appears inline (for example, from a race).
- **Data:** the picker loads `decks:list` and `decks:stats` itself, reloading on `cardsChanged`.
- **Deleted decks:** selected ids that are no longer in the list are dropped from the selection, via `onChange`.
- **Why build it:** it's about 150 lines, and the app has no component library. Pulling in react-select or downshift for one control isn't worth the bundle or the styling conflicts.

### D5. Library state is lifted into `App`
`App` holds `libraryFilters = {deckIds: string[], q: string, attentionOnly: boolean}` and `flash: string | null`, and passes them to `LibraryScreen`. Because the state lives in `App` rather than in `LibraryScreen`, it survives navigation and resets on restart.

The `library` route accepts `{ name: 'library', flash?: string }`. Navigating there sets `flash`, and any other navigation clears it.

**Filtering happens in the renderer:**
- The deck filter matches any selected deck, or all decks when none are selected.
- Each search term must appear (case-insensitive) in the question or the answer.
- The attention filter keeps `needs_attention` or `failed` cards.

**Alternative considered:** filtering in SQL with `LIKE`. Rejected for now: all cards are already loaded for the nav's attention badge, and a few thousand cards filter in under a millisecond.

### D6. Repair pane layout
- **Docked:** when `repairing` is on, `CardDetail` wraps its content in `.with-pane` (`display:grid; grid-template-columns: minmax(0,1fr) 380px; gap:16px`). It also adds a class to `.main` that lifts the 1100px max-width, so the card column doesn't shrink to about 700px.
- **Pane:** `position: sticky; top: 0; height: calc(100vh - 48px)`, with a flex column. The message list scrolls (`flex:1; overflow:auto`), and the options and input stay pinned at the bottom. `.chat`'s 50vh cap is removed inside the pane.
- **Drawer:** below `@media (max-width: 1180px)` (about 860px of content after the nav), the pane becomes `position: fixed; right: 0; top: 0; bottom: 0; width: min(420px, 92vw)`, with a shadow and a close button. The card stays underneath, undimmed, so the user can still scroll it.
- **Opening:** the red "needs attention" notice still holds the "Fix with assistant" button. While the pane is open, the notice stays visible, which keeps the tab bar in the same place whether or not the pane is open.

### D7. Navigation after Apply
`RepairChat` gets an `onApplied(label, status)` prop in place of today's inline success message:
- **Applied:** `CardDetail` calls `nav({ name: 'library', flash })`. The flash reads `Applied: <label>`, followed by:
  - " · new checks are being generated, the card will be retested" when the status is `queued` or `generating`
  - " · card is ready" when it's `ready`
  - " · still needs attention" otherwise
- **Blocked:** the result keeps the current in-pane table and "Apply anyway".

### D8. Confirmations
A small `ConfirmPanel` renders inline: a message, an optional "type X to confirm" field, and Cancel and Confirm buttons.

It's used for:
- **Card delete:** shown in the card header.
- **Deck delete:** shown in Manage decks, with the move-or-delete radio choice and a target `DeckPicker` (single select, without creation, excluding the deck being deleted).

Native `confirm()` dialogs are avoided. They block the renderer, can't hold the move-or-delete choice, and look out of place.

## Risks / Trade-offs

- **Dedupe renames a user's deck** → it only happens on databases that already have duplicates, the rename is visible, and the user can rename it back now.
- **Client-side filtering won't scale to very large libraries** → acceptable at personal scale. `cards:list` can take filters later without a UI change.
- **Moving cards changes which study selections include them** → expected. The schedule and history are untouched.
- **The breakpoint is in window pixels, not container width** → the nav has a fixed width, so the two match. A container query is an option if the nav ever collapses.

## Migration Plan

- **Migration 3** is append-only, like the earlier ones.
- **`decks:dueCounts` removal:** its callers (Library, Study) are updated in the same change, so nothing outside this change depends on it.
- **No data shape changes** beyond the index and the trimmed or deduped names.
