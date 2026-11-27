## MODIFIED Requirements

### Requirement: Manage the current deck
With a deck current (selected in the deck navigation panel, which shows the tree), the Library content pane header SHALL show its path, card and due counts (both including its subdecks, archived ones included), and Rename, New subdeck, Move to…, Study options, a state control and Delete. There SHALL be no separate "Manage decks" panel. The delete dialog's subdeck count SHALL cover archived subdecks, and when any are effectively archived the dialog SHALL say how many.

#### Scenario: Open panel
- **WHEN** the user selects a deck in the deck navigation panel
- **THEN** the content pane header shows its card and due counts and Rename, Study options and Delete actions

#### Scenario: Tree with roll-up counts
- **WHEN** "B" (2 cards) is under "A" (1 card) and "A" is expanded in the deck navigation panel
- **THEN** "B" is listed indented directly under "A", the header shows 3 cards when "A" is current, and it shows 2 cards when "B" is current

#### Scenario: Delete dialog counts archived subdecks
- **WHEN** "A" has an active subdeck and an archived subdeck, and the user clicks Delete with "A" current
- **THEN** the dialog says "A" has 2 subdecks

#### Scenario: Delete dialog names archived subdecks
- **WHEN** "A" has 3 subdecks, 2 of them archived, and the user clicks Delete with "A" current
- **THEN** the dialog says its 3 subdecks include 2 archived subdecks

#### Scenario: No archived subdecks
- **WHEN** none of "A"'s subdecks are archived and the user clicks Delete with "A" current
- **THEN** the dialog does not mention archived subdecks

#### Scenario: No Manage decks panel
- **WHEN** the Library is open
- **THEN** it offers no "Manage decks" button or panel

#### Scenario: Rename the current deck
- **WHEN** "B" under "A" is current and the user renames it to "Bee"
- **THEN** the deck navigation panel, the header and the Deck column of B's cards show "Bee"

#### Scenario: Rename onto a sibling's name
- **WHEN** "A" contains "B" and "C", "B" is current, and the user renames it to "c"
- **THEN** a readable "already exists in A" message is shown and "B" keeps its name

### Requirement: Study options from the keyboard
The Study options form SHALL take keyboard focus when it opens, on the current choice of its first option (new cards per day), so the arrow keys start from the deck's current setting. Esc SHALL cancel it and put focus back on the Study options button; saving SHALL also return focus there.

#### Scenario: Esc closes the form
- **WHEN** the Study options form is open and Esc is pressed
- **THEN** the form closes without saving and focus is on the Study options button

#### Scenario: Focus on open
- **WHEN** Study options is activated from the keyboard for a deck without a new-card override
- **THEN** focus is on the new-card "Use default (N)" choice

#### Scenario: Focus on a custom choice
- **WHEN** Study options is activated from the keyboard for a deck with a new-card override
- **THEN** focus is on the new-card Custom choice

## ADDED Requirements

### Requirement: Desired retention in Study options
The Study options form SHALL have a Desired retention row: the inherited value, labelled "Use default (N%)" or, when an ancestor deck overrides it, "Inherit from “<deck>” (N%)", or Custom, a whole percent from 70 to 97, starting from the deck's own choice. Saving SHALL store Custom as the deck's override and clear it for the inherited choice. The row SHALL say a change applies from each card's next review.

#### Scenario: Custom retention saved
- **WHEN** a deck without an override has Study options open, Custom 80 is chosen for desired retention and the form is saved
- **THEN** the deck's desired retention override is saved as 0.8

#### Scenario: Back to the inherited value
- **WHEN** a deck with an override of 0.8 has Study options open, the inherited choice is picked and the form is saved
- **THEN** the deck's override is cleared

#### Scenario: Inherited from a parent
- **WHEN** Study options is opened for "Cell", which has no override, under "Bio" with an override of 0.8
- **THEN** the retention row offers "Inherit from “Bio” (80%)", chosen

#### Scenario: Default reflects Settings
- **WHEN** the default desired retention is changed to 85% in Settings and saved, then Study options is opened for a deck that inherits it
- **THEN** the retention row offers "Use default (85%)"

#### Scenario: Invalid custom retention
- **WHEN** a custom desired retention outside 70–97 or not a whole number is entered
- **THEN** the form cannot be saved and says the allowed range

### Requirement: Study options defaults follow Settings
The "Use default (N)" choices in Study options SHALL show the defaults currently saved in Settings, including after they change while the app is open.

#### Scenario: New default after saving Settings
- **WHEN** New cards per day is changed from 30 to 20 in Settings and saved, then Study options is opened for a deck without overrides
- **THEN** the new-card row offers "Use default (20)"
