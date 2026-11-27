# Design

## Context

T-059 added the keyboard foundation: `useInlinePanel` (focus into a panel, Esc closes, focus back to the trigger),
`Dialog`, `isTypingTarget`, `nothingFocused`, `landOn`, and the per-screen blocks in `shortcuts.ts`. App moves focus
to a new screen's heading after each route change. CardDetail's Back button navigates to the route's `back`, or the
Library. The Library's deck tree (`DeckNav`) renders each entry as a toggle button plus a name button, all Tab stops;
the card rows are `<tr onClick>` with only the checkbox focusable.

## Goals / Non-Goals

**Goals:** every Library action reachable from the keyboard; the deck tree as an ARIA tree; every Library inline
form/panel taking and returning focus the same way; Back from a card refocusing its row.

**Non-Goals:** CardDetail itself (T-061), the keyboard e2e walkthrough (T-066), DeckPicker's own keyboard model.

## Decisions

### Card rows
The question is a `button.link.card-link` inside its cell (like SubdeckList's name button); its click stops
propagation so the row's mouse handler doesn't open the card twice. The checkbox cell is unchanged, so it stays the
first stop in the row. Each button carries `data-card-link=<id>` for refocusing.

### Back to the row via the route
`Route['library']` gains `focusCard?: string`. Opening a card from the Library passes
`back: { name: 'library', focusCard: id }`; CardDetail already navigates to `back`, so no CardDetail change is
needed. `LibraryScreen` gets `focusCard` from App and, while it is set and not yet used, focuses the matching
`[data-card-link]` after each render once it exists and `nothingFocused()` holds (App's landing on the heading counts
as nothing). It is used once per Library mount, so later re-renders don't steal focus. Alternative considered: a
module-level "last opened card" in Library.tsx; rejected because it would also fire when the user came back through
the sidebar instead of Back.

### Deck tree: ARIA tree, flat with levels
`<ul role="tree" aria-label="Decks">` with one `<li role="treeitem">` per entry, carrying `aria-level` (All decks
and top-level decks 1, then depth+1), `aria-expanded` (decks with listed subdecks), `aria-selected` (the current
deck) and a roving `tabIndex` (0 on the active entry, -1 elsewhere). The rows stay flat (not nested groups) because
`navRows` is flat and the CSS indents by `--depth`; ARIA allows a flat tree described by `aria-level`. "All decks" is
a sibling at level 1 rather than the parent of every deck: making it a parent would need an expanded state it can
never leave.

The existing toggle and name buttons stay for the mouse (and keep their class names and labels, which the e2e uses),
but get `tabIndex={-1}`; focus that lands on them by a click is moved to their treeitem, so key handling has one
place. Keys are worked out by a pure `treeKey(rows, at, key, searching)` in `deckNav.ts` returning
`{ focus } | { toggle } | { select } | null`; DeckNav applies it. `active` (the roving stop) resets to the current deck
whenever the current deck changes, and falls back to the current deck (or All decks) when the active entry is no
longer listed. While the search has text, Right/Left only move (child/parent), never toggle. The search box keeps its
own ↑/↓/Enter/Esc behaviour.

### Inline panels
Deck header forms render inside `InlineForm`, a small wrapper keyed by form and deck that calls
`useInlinePanel(true, onCancel)` and wraps the form in its ref'd `div`. `autoFocus` is removed from the create/rename
inputs: autoFocus runs before effects, so `useInlinePanel` would take the field itself for the trigger.
`ConfirmPanel` (shared, `ui.tsx`) still autofocuses its type-to-confirm field, and a delete that starts on "delete the
cards" shows it on mount; to keep focus returning to Delete in that case, `InlineForm` also records the trigger during
its first render (before any autoFocus) and, on unmount, if focus fell to the page, focuses it — or the pane heading
(`landOn`) when the trigger is gone. ImportPanel calls `useInlinePanel(true, onClose)` itself (the file input is its
first field). The bulk picker's wrapper uses `useInlinePanel(picking, …)`; its autoOpened list focuses its own search
first, so the Library refocuses the "Move to…" button itself after the picker closes, when focus fell to the page and
the button is enabled.

### Flash
`role="status"` on the flash; Dismiss already navigates to `{ name: 'library' }`, and App's route-change focus lands
on the heading since the button is gone.

## Risks / Trade-offs

- Interactive buttons inside a treeitem are not ideal for screen readers; they are `tabIndex=-1` and the treeitem has
  its own accessible name (`aria-label` = path), so the tree reads correctly.
- The bulk picker takes two Esc presses (list, then panel) — the picker's list owns Esc and stops its propagation.
