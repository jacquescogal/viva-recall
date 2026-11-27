# Spec Delta

## ADDED Requirements

### Requirement: Connection test outcome is announced
When a connection test starts and when it ends, the outcome SHALL be announced to assistive technology as a status, without moving focus: that the test is running, then either that all connections passed, or how many failed and which, or the error that stopped the test.

#### Scenario: One connection fails
- **WHEN** the user runs the connection test and the appeal agent fails while the others pass
- **THEN** the status announces "1 of 3 connections failed: appeal." and the per-target results table is shown

#### Scenario: All pass
- **WHEN** every connection passes
- **THEN** the status announces "All connections passed."

### Requirement: Saving settings is announced
When Save settings succeeds on the Settings page, "Settings saved." SHALL be announced as a status without moving focus; when it fails, the error SHALL be shown and announced.

#### Scenario: Save succeeds
- **WHEN** the user saves the settings
- **THEN** "Settings saved." is announced

### Requirement: Wizard marks the current step
The setup wizard's step indicator SHALL mark the current step for assistive technology.

#### Scenario: Second step
- **WHEN** the wizard shows its second step
- **THEN** "2. Agents" is marked as the current step and no other step is
