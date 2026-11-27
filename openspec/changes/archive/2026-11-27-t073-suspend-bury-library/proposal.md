# Proposal

## Why

Cards can now be suspended and buried (the data model and every queue honour it), but the learner has no way to
do either: there are no controls. This change adds them where learners manage cards: the card page for one card
and the Library for many at once, with badges and a filter so suspended cards are easy to find again.

## What Changes

- Card page: "Suspend" / "Unsuspend" and "Bury until tomorrow" / "Unbury" buttons beside Move, Duplicate and
  Delete, and a badge in the header: "Suspended", "Suspended (leech)" or "Buried until tomorrow" (or until a
  date). The button that was pressed keeps focus, changes its label, and the change is announced.
- Library: bulk "Suspend", "Unsuspend" and "Bury" buttons beside "Move to…" for the selected shown cards, with
  a flash ("Suspended 12 cards", "Buried 3 cards until tomorrow"); focus goes to the flash.
- Library rows show a "suspended" / "suspended (leech)" / "buried" badge beside the card status.
- Library: a "Suspended only" filter beside "Needs attention only", kept with the other Library filters across
  navigation; it narrows the card sections like the attention filter ("N of M") and clears the selection.
- e2e: card page and Library screenshots with a suspended card; the keyboard walkthrough selects a row with
  Space and suspends (then unsuspends) it with the bulk buttons.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-suspension`: adds the card page and Library controls for suspending and burying, and their badges.
- `library`: adds the "Suspended only" filter and the suspension badges on card rows.

## Impact

- `src/renderer/src/screens/CardDetail.tsx`, `src/renderer/src/screens/Library.tsx`,
  `src/renderer/src/libraryFilter.ts`, `src/renderer/src/librarySelection.ts`, `src/renderer/src/deckPane.ts`,
  a small `src/renderer/src/components/SuspensionBadge.tsx`, `src/renderer/src/styles.css` (own section),
  their tests, and `e2e/run.mjs`.
- Uses the existing `cards:suspend`, `cards:bury` and `cards:unbury` channels; no main-process change.

## Assumptions

- Bulk actions in the Library are "Suspend", "Unsuspend" and "Bury" (no bulk "Unbury": a burial ends by itself
  the next day, and the card page offers Unbury). They act on the selected shown cards, then clear the
  selection like "Move to…" does, and show a flash; focus moves to the flash because the buttons become disabled
  once nothing is selected.
- A card's burial counts as current only while its end is still in the future; an expired burial shows no badge
  and the card page offers "Bury until tomorrow" again. The badge says "Buried until tomorrow" when the burial
  ends on the next local day, else "Buried until <date>".
- The "Suspended only" filter lists cards suspended for any reason (by the learner or as a leech); a separate
  leech filter is left for later. Unlike the attention filter, it does not switch itself off when no card is
  suspended: the section shows "No cards match" with Clear search, which also clears it.
- No keyboard shortcuts are added; every control is a Tab-reachable button.
- While a suspend or bury request is in flight the card page button stays enabled (so focus never drops); a
  second press while busy is ignored.
