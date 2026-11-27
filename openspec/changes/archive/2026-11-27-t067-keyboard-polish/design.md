# Design

## Context

Review follow-ups to the keyboard work (T-059..T-066). Two places kept "where focus goes when we come back" in
module-level variables (CardDetail's appeal return, StudySummary's missed-card return), and the appeal's back route
was built as `{ name: 'card', id, tab }`, dropping the card page's own `back`.

## Decisions

### Return focus lives in the route

- Card route: `{ name: 'card'; id; tab?; back?; focusRow?: string }`. The History and Appeals tabs build the appeal's
  back route as `{ name: 'card', id, tab, back, focusRow: <mark or appeal id> }`. `AppealScreen` is untouched; App
  already calls `setRoute(route.back)` on close.
- CardDetail keeps the `focusRow` it was given in a ref and hands it only to the tab it opened on; the tab's effect
  focuses `[data-return-focus=<row>]` once its rows load, if nothing in particular has focus, and clears the ref so a
  later tab switch never re-focuses it. A different card id (duplicate) resets it.
- Study route: `{ name: 'study'; focusMissed?: number }`. The summary's missed link navigates to
  `{ name: 'card', id, back: { name: 'study', focusMissed: k } }`; App passes `route.focusMissed` to StudyScreen,
  which passes it to `SessionSummaryView`, which focuses that link once (by mount, in a ref). A fresh summary
  (route without `focusMissed`) keeps Back's autofocus.
- Alternative considered: keeping module variables with stricter keys. Rejected: route fields can't leak across
  screens and need no clean-up rules.

### `useInlinePanel(open, onClose, { trigger? })`

- `trigger` (an element or null) overrides the "element focused when the panel opened" guess. Without it, an element
  already inside the panel at that moment is not recorded as the trigger (null instead), so a child autofocus can't
  pose as the trigger.
- InlineForm (deck header forms) passes the trigger it captures during render, so Esc on the header Delete button
  closes the Delete confirmation even when its type-to-confirm field autofocused. Its own unmount effect keeps only
  the "trigger gone → pane heading" fallback.
- CardDetail passes its page-level `panelTrigger` (the toggle button pressed) explicitly and drops its separate
  refocus effect; `deckListKeys` drops the rAF refocus (DeckPicker's `closeList` already puts focus on its button)
  and keeps only "Esc in the Move list closes the Move panel".

### Focus after setup

App's route-focus effect also depends on `setupComplete`, and does not mark a route as shown while `<main>` isn't
mounted (the wizard is showing). The wizard's `onDone` route change is then handled once the shell renders.

### Deck tree description

Each treeitem keeps `aria-label={path}` and gets `aria-describedby` pointing at the count span, a hidden unit span
("card"/"cards") and, if present, the badge span. Ids come from `useId()` plus the deck id.

### e2e walkthrough

- `focusInfo` returns early for landing spots (no clone), with a comment that the clone placed beside the element can
  change sibling selectors (`:first-child`, `+`) for the moment of the read.
- The 400 ms Study sleep becomes: press Enter, wait up to 250 ms for the card to change, retry while the result guard
  swallows Enter (bounded).
- The loop checks it finished within its 12-card cap with a message naming the cap.
- `tabToButton(/^Review questions/, { back: true })`; `keyboardWalkthrough(page, theme)`.

## Risks / Trade-offs

- Retrying Enter during the Study result guard relies on the guard swallowing Enter (it does: `useActionRow`
  prevents default). Bounded retries keep a real failure visible.
