## ADDED Requirements

### Requirement: Library deck tree entries describe their count and state
Each deck tree entry's name SHALL be its deck path ("All decks" for the root), and its accessible description SHALL
give its card count and, for an effectively inactive or archived deck, its state badge text.

#### Scenario: Entry description
- **GIVEN** "A" has 5 cards and is inactive, and "C" has 1 card
- **WHEN** a screen reader reads the tree entries
- **THEN** "A" is described as "5 cards Inactive" and "C" as "1 card"

### Requirement: Library bulk picker list closes onto its button
Esc in the bulk "Move to…" picker's open deck list SHALL close only the list, with focus on the picker's deck button,
never the page; a second Esc SHALL close the picker with focus on "Move to…".

#### Scenario: Bulk picker, Esc twice
- **GIVEN** rows are selected and the user opened the bulk "Move to…" picker with Enter (its deck list open)
- **WHEN** the user presses Esc, then Esc again
- **THEN** after the first Esc the list is closed with focus on the picker's deck button, and after the second the
  picker is closed with focus on "Move to…"

### Requirement: Card page keeps its Back destination after an appeal
The card page shown after closing an appeal opened from it SHALL keep the Back destination it had before the appeal:
"← Library" returning to the card's row when it was opened from the Library, "← Session summary" when it was opened
from a Study session summary.

#### Scenario: Library row after an appeal
- **GIVEN** the user opened a card from its Library row, opened an appeal from its Appeals tab and closed it
- **WHEN** the user activates "← Library"
- **THEN** the Library is shown with focus on that card's question in its row

#### Scenario: Session summary after an appeal
- **GIVEN** the user opened a missed card from a Study session summary, opened an appeal from its page and closed it
- **WHEN** the card page is shown again
- **THEN** its back button reads "← Session summary" and returns to the summary

### Requirement: Focus after the setup wizard
Finishing the first-run setup wizard SHALL count as a screen change: the first screen it opens (the Library, or
Calibration for Laya) SHALL get focus as after any screen change.

#### Scenario: Finish the setup wizard
- **WHEN** the user presses Enter on the wizard's Finish with Jev as the marker
- **THEN** the Library is shown with its heading focused

### Requirement: Esc on the trigger after a panel field took focus
Esc on the button that opened an inline panel SHALL close the panel, with focus staying on the button, even when a
field inside the panel took focus as it opened (the deck Delete confirmation's type-to-confirm field).

#### Scenario: Esc on Delete after the typed-name field took focus
- **GIVEN** a deck with cards and nowhere to move them, whose Delete confirmation opened with focus on its
  type-to-confirm field
- **WHEN** the user moves focus back to the header's Delete button and presses Esc
- **THEN** the confirmation closes and focus stays on Delete

### Requirement: Calibration Discard waits for Accept
While Accept thresholds is working, Discard SHALL be marked unavailable and ignore presses.

#### Scenario: Discard while accepting
- **GIVEN** the user pressed Accept thresholds and the save is still running
- **WHEN** the user activates Discard
- **THEN** Discard is marked unavailable, the result stays shown, and the thresholds are then accepted
