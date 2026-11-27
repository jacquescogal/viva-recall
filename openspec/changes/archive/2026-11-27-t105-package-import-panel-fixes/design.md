# Design

## Context

The import panel's commit outlives the panel (T-105 fix round 1). When it finished, `LibraryScreen.onImported` called
`nav({ name: 'library', flash })`, App's `setRoute`, which has no unsaved-changes check, from whichever screen the user
was on.

## Decisions

### Summary routing at App level

`LibraryScreen` gets `onImportDone(flash, { focus })` from App. It still applies the filters and expanded decks
(App-level state, harmless when another screen shows), but it no longer navigates itself. App checks the current
route (a ref):

- If the route is the Library, App sets `{ name: 'library', flash, focusFlash: focus }`. Library focuses the flash
  when a route brings `focusFlash`. This works whether the import's own Library instance is still mounted or a
  newer one is, so focus never depends on a dead instance's ref.
- Otherwise App stores the summary as `pendingFlash` and puts `"Deck package import finished. <summary>"` in an
  app-level polite live region (visually hidden). When the route next becomes the Library without a flash of its
  own, an effect adds the pending flash to that route. It marks the new route as already shown, so the screen's
  focus isn't moved a second time.

Without `onImportDone` (tests rendering the Library alone), the Library falls back to navigating to itself.

### Focus (replaces the T-105 design's Commit bullet)

- After a package import that finishes on the Library, focus is on the flash with the summary.
- After one that finishes elsewhere, focus stays where the user is; the summary is announced, and it is the flash on
  the next Library visit (focus then follows the normal screen-change rules).

### Image read that closes the package

`PackageImportService.image` rejects with a `cancelled` `PackageError` carrying the reason when the read left the
session closed. A read that merely failed still gives null. The panel treats a `cancelled` rejection, made while no
newer request was started, as a closed package: it shows the message and focuses "Choose deck package…".

### Coalesced re-plans

A field or fallback-deck change updates the choice and shows "Updating the preview…" at once. The worker plan
request is sent 200 ms after the latest change, and only if no newer request has been made since. State updates
use `setPhase(p => …)`.

## Risks / Trade-offs

- [A pending summary might be replaced by a newer import's] → each import's summary replaces the previous pending
  one; the announcements and the cards themselves remain.
