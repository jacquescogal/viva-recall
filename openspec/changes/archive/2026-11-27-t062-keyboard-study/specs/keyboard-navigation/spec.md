## ADDED Requirements

### Requirement: Study deck picker keys
The deck picker used on the Study lobby (and everywhere else the shared picker is used) SHALL follow the listbox pattern. On its closed button, ↓ or ↑ SHALL open the list, as Enter and Space do. In the open list, ↑ and ↓ SHALL move the highlight, and while the search box is empty or after the user has moved the highlight with a key, Home and End SHALL highlight the first and last row and, in multi-select mode, Space SHALL toggle the highlighted deck (otherwise those keys edit the search text).

#### Scenario: Toggle with Space and close with Esc
- **WHEN** the Study lobby's deck picker is open in multi-select mode with nothing typed, and the user presses ↓, Space and Esc
- **THEN** the highlighted deck is toggled, the list closes, focus is on the picker's button, and no session starts

#### Scenario: Open from the button
- **WHEN** the picker's button has focus and the user presses ↓
- **THEN** the list opens with focus in its search box

#### Scenario: Space while searching
- **WHEN** the user has typed "cell" in the search box without moving the highlight and presses Space
- **THEN** a space is typed into the search text and no deck is toggled

### Requirement: Study deck picker returns focus to its button
In the deck picker's open list, Enter SHALL choose the highlighted row as before (single-select: choose and close; multi-select: toggle and keep the list open) and Esc SHALL close the list; neither SHALL reach the screen's own shortcuts. When the list closes by Esc, by choosing in single-select mode, or after creating a deck, focus SHALL be on the picker's button.

#### Scenario: Esc returns to the button
- **WHEN** the Study lobby's deck picker is open and the user presses Esc
- **THEN** the list closes, focus is on the picker's button and no session starts

#### Scenario: Choose with Enter in single-select mode
- **WHEN** a single-select deck picker is open and the user presses ↓ then Enter
- **THEN** the highlighted deck is chosen, the list closes and focus is on the picker's button

### Requirement: Study deck picker never traps Tab
While the deck picker's list is open, Tab SHALL move from its search box through the list's enabled footer buttons (multi-select: Clear, Select shown) and, from the last, close the list and focus the next visible control after the picker, wrapping to a dialog's first control at a dialog's end. Shift+Tab SHALL move back and, from the search box, close the list onto the picker's button. Focus leaving the picker any other way SHALL close the list.

#### Scenario: Tab moves on
- **WHEN** a single-select deck picker, or a multi-select one with nothing chosen and no deck shown, is open and the user presses Tab
- **THEN** the list closes and focus is on the next control after the picker

#### Scenario: Tab through the footer
- **WHEN** the Study lobby's deck picker is open with a deck chosen and the user presses Tab three times
- **THEN** focus moves to Clear, then Select shown, then the list closes and focus is on Start session

#### Scenario: Clear from the keyboard
- **WHEN** the user Tabs to Clear and presses Enter
- **THEN** every chosen deck is removed and focus is back in the search box

#### Scenario: Shift+Tab goes back to the button
- **WHEN** the deck picker is open with focus in its search box and the user presses Shift+Tab
- **THEN** the list closes and focus is on the picker's button

#### Scenario: Hidden and dialog controls
- **WHEN** the picker is the last visible control in a dialog, followed only by a hidden control, and the user Tabs out of it
- **THEN** the list closes and focus is on the dialog's first control, never on the page

### Requirement: Study forecast month buttons keep focus
Pressing the forecast's Previous month or Next month button from the keyboard SHALL not lose focus: the buttons SHALL stay usable while the next month loads, and when Previous month becomes disabled because the current month is shown again, focus SHALL move to Next month. When "Next due" shows a day with no Study ahead button, focus SHALL go to that day.

#### Scenario: Back to the current month
- **WHEN** the forecast shows next month, Previous month has focus and the user presses Enter
- **THEN** the current month is shown and focus is on Next month

#### Scenario: Through months while loading
- **WHEN** Next month has focus and the user presses Enter twice before the first month has loaded
- **THEN** focus stays on Next month and the calendar shows the month two ahead

### Requirement: Study summary returns to the missed card
On the session summary, the missed cards' links SHALL be reachable with Tab in list order, before Back. After the user opens a missed card from its link and goes back to Study, the summary SHALL be shown with focus on that card's link.

#### Scenario: Open a missed card and come back
- **WHEN** the summary lists two missed cards, the user Tabs to the second card's link, presses Enter, and then goes back from the card's page
- **THEN** the summary is shown and the second card's link has focus

#### Scenario: Summary shown afresh
- **WHEN** a session ends and its summary is shown
- **THEN** Back has focus as before
