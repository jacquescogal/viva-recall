# Proposal: Undo control and Ctrl/⌘+Z in Study

## Why

A slip of the finger in a study session (pressing 1 instead of 3, moving on before noticing the marker's verdict) records a rating the learner did not mean, and it shapes the card's schedule. The engine can already undo a card's latest rating (`study:undo`); the learner needs a way to reach it: "undo last rating" from the Study screen, by button or by keyboard.

## What Changes

- The Study screen keeps a **session undo stack** of the ratings recorded in the current session (cleared when a session starts). An **Undo rating** button with a visible key hint is shown during a session and on the session summary; **Ctrl+Z** (⌘Z on macOS) does the same when no text field has focus.
- Undo takes the newest rating off the stack, calls `study:undo` for it, and puts the session back to just before that card was answered: the card is shown unanswered with focus in its answer box (or option list); a retry copy an Again rating inserted is removed, so the progress total shrinks back; the card's summary entry is dropped, so a card answered again is listed once. Repeated undo walks back through the session newest first. On the summary screen undo returns to the last card.
- After an Easy upgrade the stack holds the replacement rating's id, so the upgrade itself is what gets undone.
- **Undo stops at a disputed answer** (human decision): when the newest entry on the stack is an answer whose mark was disputed in the session, the control is disabled and says why.
- Ctrl/⌘+Z in a text field (the answer box) is left to the field: it undoes typing, never a rating. The app keeps the default application menu (its Edit > Undo is what makes text undo work on macOS); the page handles the key first and claims it only when it undoes a rating.
- The shortcuts help lists the key in the Study block; the keyboard-only e2e walkthrough rates a card, presses Ctrl/⌘+Z and checks the same question is back with focus in the answer box.
- Carry-overs from the undo engine (T-070):
  - the session's appeal outcome ignores undone review-log entries (an undone entry is not "live");
  - self-rating a mark is refused unless the mark's verdict is unsure (undo can leave a correct or wrong mark with no live rating);
  - the card page's Review log puts a gap before the "Undone" badge and shows a dash for an undone entry's due date;
  - the replay requirement is reworded to replay every live entry (neither superseded nor undone).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `review-scheduling`: adds the session undo control and its rules (stack, return to the card, retry and total, summary, disputed stop, self-rating needs an unsure mark, appeal outcome uses live entries); rewords schedule replay to "live" entries; the review log shows no due date for undone entries.
- `keyboard-navigation`: adds the Ctrl/⌘+Z study shortcut, its key hint and help entry, and that it leaves text fields to native text undo.

## Impact

- Renderer: `screens/Study.tsx` (undo stack, control, key), `screens/StudySummary.tsx` (actions slot for the control), `studyQueue.ts` (`unrequeue`), `keys.ts` (`undo` key action), `shortcuts.ts` (Study block), `studyStats.ts` (`appealOutcome`), `screens/CardDetail.tsx` (Review log row).
- Main: `services/study.ts` (`selfRate` refuses a non-unsure mark). No change to `src/main/index.ts`: the default menu is kept (see design).
- e2e: keyboard walkthrough Study flow gains the undo steps.
- No IPC, schema or migration changes.

## Assumptions

- Undo is only available within the screen's current session: after Back to the lobby, or after the Study screen is left and re-opened (for example to look at a missed card from the summary), the stack is gone. Ratings from an earlier session are not undone from the Study screen.
- A card that ended unrated because its unsure mark's appeal closed without a rating counts as a disputed answer, so undo stops there too.
- Undo of a card answered but not yet rated (a marker error or an unsure verdict still waiting for a self-rating) goes back past it: the earlier card is shown and the unrated card is shown again in its turn.
- If `study:undo` refuses (for example the deck was archived meanwhile), the error is shown and the session is left as it was.
