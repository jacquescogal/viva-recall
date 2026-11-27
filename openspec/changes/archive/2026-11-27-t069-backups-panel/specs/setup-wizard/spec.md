## ADDED Requirements

### Requirement: Backups section in Settings only
The Settings page SHALL include a Backups section listing every backup with its date, kind and size, newest first, with Back up now, Restore… on each row, Restore from file…, Open backups folder and a "Keep daily backups for N days" field (1–60, saved with Save settings). The first-run setup wizard SHALL NOT show it.

#### Scenario: Back up now
- **WHEN** the user activates Back up now in Settings
- **THEN** a new manual backup appears at the top of the list and its creation is announced as a status

#### Scenario: Wizard has no Backups section
- **WHEN** the first-run setup wizard is shown, at any step
- **THEN** no Backups section is shown

### Requirement: Restore asks for confirmation
Choosing Restore… on a backup, or picking a file with Restore from file…, SHALL open a confirmation dialog that names the backup's date (or the file), warns that changes made since then will be replaced, and says a safety backup of the current data is taken first. Nothing SHALL be replaced until the user confirms; Cancel SHALL close the dialog without changes. Once confirmed, the restore SHALL NOT be cancellable: Cancel, Esc and clicking outside do nothing until it ends.

#### Scenario: Cancel a restore
- **GIVEN** the restore confirmation for a backup is open
- **WHEN** the user cancels
- **THEN** the dialog closes and the study data is unchanged

#### Scenario: No cancelling mid-restore
- **GIVEN** the user confirmed a restore that is still running
- **WHEN** the user presses Esc or Cancel
- **THEN** the dialog stays open

#### Scenario: Refused restore
- **WHEN** the user confirms a restore that is refused
- **THEN** the dialog stays open and shows the error, and the study data is unchanged

### Requirement: Last backup failure is shown
When a backup or backup cleanup has failed since the app started, the Backups section SHALL show when it happened and the error message as a status. The outcome of Back up now SHALL likewise be shown in the section, not only announced.

#### Scenario: A failed backup
- **GIVEN** the daily backup failed when the app started
- **WHEN** the user opens Settings
- **THEN** the Backups section shows the failure's time and message in a status region
