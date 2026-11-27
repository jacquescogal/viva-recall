# Design

## Context

The engine (see the archived suspend/bury change) gives every card `suspended` (`'user' | 'leech' | null`) and
`buried_until` (an instant, possibly in the past: expired burials are never cleared), and the channels
`cards:suspend [ids, on]`, `cards:bury [ids, tz]` and `cards:unbury [ids]`, each firing `cardsChanged`. The
renderer refetches cards on that event (`cardsVersion`), so the card page and Library update by themselves.

## Goals / Non-Goals

- Goals: card page and Library controls, badges, the "Suspended only" filter, keyboard focus rules.
- Non-goals: leech-specific filter, badges beyond "Suspended (leech)", or a leech repair action; Study screen
  controls; any main-process change.

## Decisions

- **One place decides what a card's state reads as.** `libraryFilter.ts` gains `isSuspended(c)` and
  `isBuried(c, now)` (burial end after `now`); `components/SuspensionBadge.tsx` renders the badges from them
  (`variant: 'page' | 'row'`). A later leech task can extend the badge and add a filter beside
  `suspendedOnly` without touching the call sites.
- **"Buried until tomorrow".** The card page compares the burial end's local date with tomorrow's local date;
  equal reads "tomorrow", else the date (`fmtDate`). Rows only say "buried" (column space is tight).
- **Card page buttons are direct toggles**, not panels: they stay enabled while the request runs (a busy press is
  ignored) so the focused element is never disabled; the same element changes label after the reload, so focus
  stays. A visually hidden `role="status"` region announces "Card suspended" etc.
- **Library bulk actions** reuse the Move pattern: act on `selectedIds`, clear the selection, `nav` to the
  Library with a flash. Clearing the selection disables the buttons, so focus would fall to the page; the
  screen instead lands focus on the flash (`landOn`, so it counts as a landing spot) in an effect that runs
  before the App's route-change focus, which then leaves it there.
- **Filter.** `LibraryFilters.suspendedOnly` (default false) lives with the other filters in App state, so it
  persists exactly like them. It is part of `filtersKey` (selection cleared), `searching` ("N of M") and
  `clearSearch`. The section totals (`inDeck`) ignore it, like the attention filter.

## Risks / Trade-offs

- [The burial end is computed in main from the tz offset at burial time] → the badge reads the stored instant,
  so a later time-zone change can make "tomorrow" show as a date; acceptable.
- [Bulk "Unsuspend" with "Suspended only" on empties the list] → the "No cards match" state with Clear search
  shows; focus is on the flash, not lost.
