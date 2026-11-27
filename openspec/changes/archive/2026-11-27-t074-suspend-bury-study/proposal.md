# Proposal

## Why

Cards can be suspended and buried from the card page and the Library, but not while studying, which is when
the learner usually notices that a card is broken, unwanted or simply not worth seeing again today. This
change lets them set the current card aside from the study session itself. It also closes three gaps left in
the Study screen's undo control: its "stops at a disputed answer" reason and its errors are not tied to the
control for assistive technology, another action could run while an undo request was still in flight, and
Ctrl/⌘+Z was claimed even when nothing could be undone.

## What Changes

- Study session: "Bury" (until tomorrow) and "Suspend" buttons for the current card. Before the card is
  answered they sit in the session tools row under the progress bar, beside Undo rating; once the result
  shows they are part of the result's action row (its arrow-key set), after Next.
- Either one asks main to bury (in the learner's time zone) or suspend the card, then takes every presentation
  of it out of the session: later retries are dropped and the progress total shrinks. The next card is shown
  with focus in its answer box or option list, or the summary when none is left. A presentation already
  rated keeps its summary entry; an unrated one is skipped.
- The card's ratings leave the session's undo stack (a set-aside card is not walked back into the session);
  other cards stay undoable. Setting a card aside is not itself undoable from the session: the card page and
  the Library offer Unsuspend / Unbury.
- The session summary gains a line with how many cards were buried and suspended.
- Undo control: the stop reason is linked with `aria-describedby`; undo and set-aside errors are announced
  (`role="alert"`). While an undo or set-aside request is in flight, Next, Enter, rating, Submit and the other
  result actions do nothing. Ctrl/⌘+Z is left unclaimed (no `preventDefault`) when nothing can be undone.
- e2e: a Study screenshot of the session tools row (Undo rating, Bury, Suspend), light and dark; the
  keyboard walkthrough Tabs to Bury on a card, presses Enter and sees the next card, then unburies it.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-suspension`: adds burying and suspending the current card from a study session, and the summary line.
- `keyboard-navigation`: adds the keyboard behaviour of those controls and the undo control's announcements,
  in-flight blocking and unclaimed key.

## Impact

- `src/renderer/src/screens/Study.tsx`, `src/renderer/src/screens/StudySummary.tsx`,
  `src/renderer/src/studyQueue.ts`, `src/renderer/src/studyStats.ts` (an optional field on `SessionRecord`),
  `src/renderer/src/styles.css` (the Study undo section), their tests, and `e2e/run.mjs`.
- Uses the existing `cards:bury`, `cards:suspend` and `cards:unbury` channels; no main-process change.

## Assumptions

- No keyboard shortcut is assigned: the buttons are Tab-reachable (and arrow-reachable on the result), so the
  shortcuts help is unchanged. Number keys, Enter and Ctrl/⌘+Z are already taken in Study.
- "Removed from the session" means every presentation of the card, including ones already shown: otherwise an
  undo walking back past an earlier presentation would show a card that can no longer be rated (suspended) or
  that the learner put off (buried). So "Question n of N" can step back by the earlier presentations too.
- A presentation that was rated keeps its summary entry even if a later undo walks back past it.
- The current card's result may be shown but unrated (an unsure mark, a marker error): it is then skipped,
  like an unanswered card.
- Setting a card aside cannot be undone from the session; Undo rating continues with the other cards.
- While a rating, submit or dispute request is in flight, Bury and Suspend do nothing (marked unavailable but
  kept focusable), so a result can't arrive for a card that already left.
