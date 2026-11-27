## MODIFIED Requirements

### Requirement: Saving settings is announced
When Save settings succeeds on the Settings page, "Settings saved." SHALL be announced as a status without moving focus; when it fails, the error SHALL be shown and announced. A refusal because a field holds an invalid value SHALL be shown once, as the status, with no second error notice repeating it, and pressing Save settings again without fixing the field SHALL announce the refusal again.

#### Scenario: Save succeeds
- **WHEN** the user saves the settings
- **THEN** "Settings saved." is announced

#### Scenario: Repeated refusal is announced again
- **WHEN** Reviews per day holds 10000 and the user presses Save settings twice without changing it
- **THEN** nothing is saved, each press announces "Settings not saved: Daily limits: Enter a whole number from 0 to 9999." as a status without moving focus, and no error notice repeats it
