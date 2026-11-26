# Design

## Context

`textSnippet` (deckNav.ts) computes `keep = max(min(10, lead), min(lead, fit - 1 - q.length))`, so the lead never drops
below 10 characters; with `fit` = 52 a match of 42+ characters then ends beyond the two-line budget. `useCardSearch`
(DeckNav.tsx) stores replies keyed by query and Show archived; a rejected `cards:search` stores `null`, which looks
the same as "not answered yet".

## Goals / Non-Goals

**Goals:** keep a long match's whole highlight inside the clamp; tell the user a card search failed.

**Non-Goals:** retrying failed searches, showing the error text, changing the 52-character budget or the CSS clamp.

## Decisions

- **Snippet lead.** `room = fit - 1 - q.length`. If `room >= 10` the lead is `min(lead, room)` as today (word-aligned);
  otherwise the lead is 0 and `before` is just "…" whenever the match doesn't start at the very beginning. This keeps
  every existing case with a lead of 10+ unchanged and only alters matches that "nearly fill the budget".
- **Failure state.** The hook returns `CardSearchResults | 'failed' | null`: `'failed'` when the latest applied reply
  for the current key was an error. A string sentinel keeps the hook's single return value and the `Library` wiring
  unchanged, and TypeScript forces callers to narrow before reading `hits`. Request numbering, keying and the
  throttled refetch are untouched, so a later successful reply simply overwrites it.
- **Placement.** The "Search failed" line uses the panel's existing muted `deck-nav-empty` style with `role="status"`
  and sits where the card section would be.

## Risks / Trade-offs

- A transient failure during a background refetch replaces good-but-stale results with the failure line until the
  next change or keystroke. Acceptable: it is rare and honest.
