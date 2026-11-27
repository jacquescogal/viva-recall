## ADDED Requirements

### Requirement: Scheduling section in Settings only
Settings SHALL have a Scheduling section after Daily limits, not in the wizard: Desired retention as a whole percent 70–97 saying higher means remembering more but reviewing more, Maximum interval in whole days 1–36500, and a "Fuzz due dates" checkbox with a one-line explanation. It SHALL show the saved values and say changes apply from each card's next review. It SHALL be saved with Save settings; an out-of-range value SHALL block the save with an inline error naming the range.

#### Scenario: Defaults shown
- **WHEN** Settings is opened and the scheduling settings were never changed
- **THEN** Desired retention shows 90, Maximum interval shows 36500 and Fuzz due dates is checked

#### Scenario: Retention saved
- **WHEN** Desired retention is set to 85 and the settings are saved
- **THEN** the saved settings hold a desired retention of 0.85 and "Settings saved." is announced

#### Scenario: Fuzz turned off
- **WHEN** Fuzz due dates is unchecked and the settings are saved
- **THEN** the saved settings have fuzz off

#### Scenario: Out-of-range retention refused
- **WHEN** Desired retention is set to 98, 69 or left empty and the settings are saved
- **THEN** nothing is saved and an error beside the field says it must be a whole number from 70 to 97

#### Scenario: Zero maximum interval refused
- **WHEN** Maximum interval is set to 0 and the settings are saved
- **THEN** nothing is saved and an error beside the field says it must be a whole number of days from 1 to 36500

#### Scenario: Not in the wizard
- **WHEN** the first-run wizard is shown at any step
- **THEN** it has no Scheduling section

### Requirement: Settings saved together
Save settings SHALL save every Settings section's fields in one save. Test connections, which saves the settings before testing, SHALL refuse while any field holds a value Save settings would refuse: it SHALL save nothing, test nothing and announce the same error.

#### Scenario: One save carries every section
- **WHEN** a daily limit, the backup keep-days and the desired retention are changed and Save settings is pressed
- **THEN** one save carries all three new values

#### Scenario: Test connections with an invalid field
- **WHEN** Reviews per day holds 10000, or Maximum interval holds 0, and Test connections is pressed
- **THEN** nothing is saved or tested and the status says the connections were not tested, naming the error
