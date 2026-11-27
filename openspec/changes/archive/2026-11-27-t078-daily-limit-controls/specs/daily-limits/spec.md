## ADDED Requirements

### Requirement: Daily limit defaults in Settings
Settings SHALL have a Daily limits panel with "New cards per day" and "Reviews per day" fields showing the saved default limits, saved with Save settings and announced like any settings save. A field that is not a whole number from 0 to 9999 SHALL block the save with an error naming the allowed range. The panel SHALL say that the values apply to every deck without its own limits.

#### Scenario: Changing the new-card default
- **WHEN** New cards per day is set to 20 in Settings and the settings are saved
- **THEN** the saved settings hold 20 new cards per day and "Settings saved." is announced

#### Scenario: Fields show the defaults
- **WHEN** Settings is opened and the limits have never been changed
- **THEN** New cards per day shows 30 and Reviews per day shows 300

#### Scenario: Invalid value refused
- **WHEN** Reviews per day is set to 10000 or left empty and the settings are saved
- **THEN** nothing is saved and the error says the limit must be a whole number from 0 to 9999

### Requirement: Parent and subdeck limits explained
The Daily limits panel and a deck's Study options form SHALL explain in plain words that studying a deck counts its subdecks' cards against that deck's limits as well as their own, and that studying a subdeck on its own uses only the subdeck's limits, not its parent's.

#### Scenario: Explanation in Settings
- **WHEN** the Daily limits panel is shown
- **THEN** it says that a subdeck studied on its own uses its own limits, not its parent's

#### Scenario: Explanation in Study options
- **WHEN** a deck's Study options form is open
- **THEN** it says that a subdeck studied on its own uses its own limits, not its parent's
