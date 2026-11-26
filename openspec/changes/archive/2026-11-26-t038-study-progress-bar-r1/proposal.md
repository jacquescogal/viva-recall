## Why

Review of `t038-study-progress-bar` found two gaps. The popup's "left" count was position-based, so once the current card was rated the text disagreed with the bar (on the last card the bar was full but the text read "1 left"). And a focused progress bar blocked the multiple-choice number keys and Enter, although the spec says focusing the bar must not change the keyboard flow; the bar is the Shift+Tab target from the option list.

## What Changes

- "Left" counts cards not yet finished: `total − finished`. On card 3 of 12 with 2 finished it still reads "10 left"; once the last card is finished it reads "0 left". The popup and value text update when a card is finished.
- With the bar focused, multiple-choice number keys still choose an option and Enter still submits, as when focus is in the card.
- Escape hides the popup while the bar is hovered or focused.
- Small tidy: the heading no longer sits in a now-unneeded flex wrapper.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `review-scheduling`: the "Study progress popup" and "Accessible study progress" requirements.

## Impact

`src/renderer/src/components/SessionProgress.tsx`, `src/renderer/src/screens/Study.tsx` and their tests.

## Assumptions

- Escape is not used anywhere else on the Study screen (only Author and Appeal screens handle it), so hiding the popup on Escape does not conflict. The popup comes back on the next hover or focus.
