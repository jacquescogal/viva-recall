# Proposal

## Why

The T-105 review found that a deck package import finishing after the user left the Library navigates back to the
Library (the summary is shown with a route change). That discards a Write cards draft, an exam in progress or an open
edit form. Three smaller issues: a sample image read that passes its time limit closes the package, but the panel
only finds out at the next re-plan; quick arrow-key changes to a field choice each run a full worker plan; and the
re-plan updates its state from a stale copy.

## What Changes

- An import never navigates. When it finishes while the Library is the current screen, its summary shows as the
  Library's flash, with focus on it after a deck package import (as now). Otherwise the summary is kept and shown as
  the flash on the next Library visit, and an app-level polite live region announces "Deck package import
  finished" with the summary, without moving focus.
- A sample image read that closes the package (time limit, worker failure) shows the panel's closed state at once.
- Field-choice changes are coalesced: only the latest choice, after it has stayed for 200 ms, is planned.
- The re-plan updates the preview with a functional state update.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `deck-package-import`: the summary after an import, the closed state after an image read time limit, and
  coalesced re-plans.
- `keyboard-navigation`: focus after a package import depends on the screen shown when it finishes.

## Impact

- `src/renderer/src/App.tsx` (pending Library flash, live region), `src/renderer/src/screens/Library.tsx`
  (`onImportDone`, `focusFlash` on the route), `src/renderer/src/screens/PackageImport.tsx`,
  `src/main/services/packageImport.ts` (`image` rejects when the read closed the package).

## Assumptions

- The app-level announcement uses `aria-live="polite"` (what `role="status"` implies) rather than `role="status"`,
  so the screens' own `role="status"` messages stay the only status elements tests and the e2e run look up.
- A pending summary waits for a Library visit that brings no flash of its own; it is shown without moving focus,
  because the visit's own focus (the screen heading) comes first.
- The text import goes through the same path; its announcement says "Import finished".
