# Design

## Placement

`.study-session-tools` (under the progress bar, from the undo change) holds Undo rating, then Bury and Suspend
while the current card is unanswered. When the result panel shows, Bury and Suspend move into its
`.action-row`, after Next, so `useActionRow`'s ← → set reaches them and Enter activates them; Next keeps the
default focus. Rendering them in one place at a time avoids two controls with the same name.

Buttons read "Bury" (title "Bury until tomorrow: hide this card until the next local day") and "Suspend"
(title "Suspend: hide this card until you unsuspend it"). While busy they use `aria-disabled` and ignore
presses, so focus is never dropped to the page.

## Taking a card out of the session

`studyQueue.withoutCard(queue, cardId)` returns the queue without every item for that card and a `shift(k)`
that maps an old index to the new one (`k` minus the removed items before it). After the IPC call succeeds:

1. If the current presentation was rated, its summary entry is appended (as Next would, but no retry is
   queued); otherwise nothing is recorded.
2. Undo stack items for the card are dropped; the others' `index` is mapped with `shift`. Their `entries`
   counts are untouched (entries are never removed here).
3. The session's `buried` / `suspended` counts grow by one.
4. `i` becomes `shift(i)` (the next remaining card). If none is left the session record is finished with the
   counts and the summary shows (focus on Back).

An undo that walks back to an earlier card truncates the summary entries to that card's count, except entries
of cards that were set aside: those cards will not be shown again, so their entries are kept.

The current item changes, so the existing focus effect moves focus to the new card's answer box or option
list.

## Undo control

- Stop reason gets an id (`useId`); the button's `aria-describedby` points at it while shown.
- A `role="alert"` container holds the undo error and the set-aside error in the tools row.
- A `locked` ref is set synchronously when an undo or set-aside request starts and cleared when it ends.
  `next`, the submit paths, number-key and button ratings, That was easy and Dispute return early while it is
  set (state alone could lag behind a fast key press).
- Ctrl/⌘+Z returns before `preventDefault` when nothing can be undone or a request is in flight.

## Summary

`SessionRecord` gains optional `buried` and `suspended` counts. The summary shows "Buried: n · Suspended: n"
(non-zero parts only) and leaves out the recalled/missed bar when no card was reviewed.
