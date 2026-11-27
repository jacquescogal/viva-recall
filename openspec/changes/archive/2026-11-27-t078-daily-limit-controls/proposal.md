## Why

The daily limit engine caps each deck's new cards (default 30) and reviews (default 300) per day, but nothing in the
app lets the user change the defaults or give a deck its own limits. The limits also behave in a way that needs
explaining: a parent deck's limit covers its subdecks when the parent is studied, while a subdeck studied on its own
uses its own limit.

## What Changes

- Settings gets a **Daily limits** panel with "New cards per day" and "Reviews per day" fields (0–9999), saved with
  Save settings, explaining that these are the default for every deck without its own limits and how parent and
  subdeck limits combine.
- The Library deck header gets a **Study options** button that opens an inline form for the current deck: for each
  limit, "Use default (N)" or a custom value. Saving sends the deck's overrides (null for "Use default"). The form
  explains how the deck's limits apply when it or its parent is studied. It takes focus on open; Esc cancels and puts
  focus back on Study options. The form is the deck's options form, so later per-deck study settings can join it.
- The deck header shows a small line with the deck's limits ("Limits: 10 new (custom) · 300 reviews (default)") when
  the deck has an override.
- The 30/300 defaults are defined once in the main process (the config defaults use the limit engine's constant).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `daily-limits`: Settings controls for the default daily limits.
- `deck-management`: the Study options form and the limits line in the deck header.

## Impact

- Renderer: new `components/LimitSettings.tsx` (Settings panel), `screens/Setup.tsx` (adds the panel, refuses to save
  an invalid value), `components/DeckPane.tsx` (Study options button, form, limits line), `deckPane.ts` (effective
  limits helper), `screens/Library.tsx` and `App.tsx` (pass the default limits to the deck header).
- Main: `config.ts` takes its default limits from `domain/limits.ts`.
- No IPC, schema or migration changes: `config:save` and `decks:setLimits` already exist.
- e2e: Settings Tab walk includes the two limit fields; new screenshots of the Settings panel and the Study options
  form; keyboard walkthrough opens Study options and closes it with Esc.

## Assumptions

- The Settings fields are saved with the existing Save settings button (like every other Settings field), and the
  save is announced with the existing "Settings saved." status. A field holding something other than a whole number
  from 0 to 9999 blocks the save with an error instead of saving a different value.
- The Daily limits panel sits right after Appearance, before the marker settings: it is about studying, and keeping it
  away from the end of the page avoids colliding with the Backups panel landing at the same time.
- The header limits line shows the deck's own limits (override or default) with where each comes from; it doesn't try
  to show the tighter cap a parent deck may impose, which the form's explanation covers.
- In the Study options form, choosing Custom starts the field at the deck's current limit (its override, or the
  default), so switching to Custom without typing keeps the same number but fixes it for this deck.
