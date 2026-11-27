## ADDED Requirements

### Requirement: Study options for the current deck
The deck header SHALL offer Study options for the current deck (not All decks), opening an inline form. For new cards and for reviews the form SHALL offer "Use default (N)", N being the Settings default, or a custom whole number from 0 to 9999, starting from the deck's current choice. Saving SHALL store the custom values as the deck's overrides and clear the ones set to Use default; Cancel SHALL change nothing.

#### Scenario: Custom new-card limit
- **WHEN** a deck without overrides has Study options open, Custom 10 is chosen for new cards and the form is saved
- **THEN** the deck's limits are saved as 10 new cards per day and no review override

#### Scenario: Back to the default
- **WHEN** a deck with a new-card override of 10 has Study options open, Use default is chosen for new cards and the form is saved
- **THEN** the deck's new-card override is cleared and it follows the Settings default again

#### Scenario: Form starts from the deck's limits
- **WHEN** Study options is opened for a deck with a review override of 50 and no new-card override, and the default is 30 new cards
- **THEN** new cards shows "Use default (30)" chosen and reviews shows Custom with 50

#### Scenario: Invalid custom value
- **WHEN** a custom value outside 0–9999 or not a whole number is entered
- **THEN** the form cannot be saved and says the allowed range

### Requirement: Study options from the keyboard
The Study options form SHALL take keyboard focus when it opens, on its first control. Esc SHALL cancel it and put focus back on the Study options button; saving SHALL also return focus there.

#### Scenario: Esc closes the form
- **WHEN** the Study options form is open and Esc is pressed
- **THEN** the form closes without saving and focus is on the Study options button

#### Scenario: Focus on open
- **WHEN** Study options is activated from the keyboard
- **THEN** focus is on the form's first control

### Requirement: Deck limits line in the header
When the current deck has a daily limit override, the deck header SHALL show the deck's new-card and review limits and whether each is the deck's own (custom) or the default, e.g. "Limits: 10 new (custom) · 300 reviews (default)". A deck without overrides SHALL show no limits line.

#### Scenario: Deck with an override
- **WHEN** the current deck has a new-card override of 10 and the default review limit is 300
- **THEN** the header shows "Limits: 10 new (custom) · 300 reviews (default)"

#### Scenario: Deck without overrides
- **WHEN** the current deck has no overrides
- **THEN** the header shows no limits line
