# Proposal

## Why

The whole app should be usable with the keyboard alone (R-025). In Study, the forecast calendar already has a
roving tab stop, but the study history heatmap's days are images with only a tooltip, so their review counts can't
be reached from the keyboard. The shared deck picker swallows Enter and Esc and then drops focus to the page as its
list unmounts, and Tab from its search box wanders through the list's footer and leaves the list open behind it.
On the session summary, opening a missed card and coming back puts focus on Back, not on the card you opened.
The forecast's month buttons also lose focus when Previous month becomes disabled.

## What Changes

- Study history heatmap: one Tab stop (today) with a roving focus; the arrows move the way they point on screen
  (← / → a week, as weeks are columns; ↑ / ↓ a day), Home / End the first shown day / today; the focused day has a visible ring, and a fixed-height detail line under the heatmap
  shows its date and review count as text (a click on a day shows it too). Hover tooltips stay.
- Recall by deck list: a Tab stop when it holds more decks than its box shows, so it can be scrolled with keys.
- Deck picker (shared by Study, Exam, Write cards, the card page and the Library): ↓ / ↑ on its button open the
  list; in the list ↑ / ↓ move, Home / End go to the first / last row and Space toggles the highlighted deck in
  multi-select mode once the search box is empty or the user has arrowed into the list; Enter chooses as before;
  Esc closes. Closing with Esc, choosing in single mode, or creating a deck puts focus back on the picker's
  button. Tab goes through the list's footer buttons (multi-select), then closes the list and moves on to the next
  control after the picker; Shift+Tab from the search box closes it and focuses its button. Focus leaving the picker any other way closes the list. An auto-opened list focuses its search box
  after the enclosing panel has seen what opened it.
- Forecast calendar: when Previous month becomes disabled under focus, focus moves to Next month; the month
  buttons stay usable while the next month loads; "Next due" falls back to focusing the day when it has no Study
  ahead button.
- Session summary: missed-card links are buttons in list order before Back; after opening one and going back,
  focus returns to that card's link.
- Shortcuts help: the Study block lists the calendar/heatmap keys and the deck picker keys.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `study-stats`: added "Keyboard study history heatmap" and "Recall by deck list scrolls from the keyboard".
- `keyboard-navigation`: added Study-specific requirements for the deck picker's keys, focus return and Tab, the
  forecast's month buttons, and returning to a missed card's link on the session summary.

## Impact

- `src/renderer/src/components/StudyStats.tsx`, `components/DeckPicker.tsx`, `screens/StudySummary.tsx`,
  `shortcuts.ts` (STUDY block only), `styles.css` (a "Study keyboard" section only).
- Tests: `components/StudyStats.test.tsx`, new `components/DeckPicker.test.tsx`, `screens/Study.test.tsx`.
- Other DeckPicker callers (Exam, Author, CardDetail Move/Duplicate, Library bulk move, Import, notes drafts) get the
  new keys and focus return; their own wrappers (T-060, T-061) keep working because the picker now does what they
  restore.

## Assumptions

- In the heatmap the arrows follow its on-screen layout (week columns, weekday rows): ← / → move a week and ↑ / ↓ a
  day, so the focus always moves the way the arrow points (the forecast calendar, whose rows are weeks, keeps ← / →
  a day and ↑ / ↓ a week for the same reason). Home is the first day shown (the 1st of the oldest month), End is
  today. Moves stop at those ends.
- Heatmap days stay `role="img"` elements (now focusable with a roving tabindex) rather than buttons: they have no
  action, and the detail line carries the text.
- "Deck chips reachable": in the multi-select picker, every chosen deck is reachable from the keyboard through the
  open list (Space or Enter on its checked row removes it); the chips' × stays a mouse shortcut.
- Space and Home / End belong to the search box while it has typed text and the user hasn't arrowed into the list,
  so deck names with spaces can still be searched.
- In multi-select mode Enter keeps toggling the highlighted deck (existing deck-management behaviour) and leaves the
  list open; Esc or Tab closes it.
- In multi-select mode Tab walks from the search box through the footer's Clear and Select shown (when enabled) and
  only then closes the list and moves on; Ctrl+A (⌘A) while arrowing in the list also does "Select shown".
