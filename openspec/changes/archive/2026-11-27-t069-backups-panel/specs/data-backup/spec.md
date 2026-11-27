## ADDED Requirements

### Requirement: Restore a backup
The user SHALL be able to restore a listed backup, or a database file they choose. Before anything is replaced the app SHALL take a pre-restore backup of the current data. The study database SHALL then be replaced by the backup's data with no leftover `-wal` or `-shm` side files from the old or the restored file, and the app SHALL restart so every screen shows the restored data.

#### Scenario: Restoring a valid backup
- **GIVEN** a study database with five reviews and a backup taken when it had two
- **WHEN** the backup is restored
- **THEN** a pre-restore backup holding the five reviews exists, the study database holds two reviews, no `-wal` or `-shm` file is left next to it and the app restarts once

### Requirement: Restore refuses unusable files
Before replacing anything, restore SHALL check a private copy of the chosen file: it SHALL pass SQLite's integrity check, contain the record of applied migrations and the core study tables, and record no migration newer than this version of the app knows. A file that fails SHALL be refused with a readable error, no pre-restore backup SHALL be taken and the study database SHALL be unchanged.

#### Scenario: Damaged file
- **GIVEN** a file that is not a valid database
- **WHEN** it is restored
- **THEN** restore is refused with an error saying the file is damaged or is not a backup, and the study database is unchanged

#### Scenario: Backup from a newer version
- **GIVEN** a backup whose newest applied migration is above the newest migration this app knows
- **WHEN** it is restored
- **THEN** restore is refused with an error saying it was made by a newer version, and the study database is unchanged

### Requirement: A restored older backup is brought up to date
When the restored backup was made by an older version of the app, the app SHALL treat it like any existing database with pending migrations when it next opens it: it SHALL write a pre-migration backup and then apply the missing migrations.

#### Scenario: Restoring a backup with fewer migrations
- **GIVEN** a backup that lacks the app's newest migration
- **WHEN** it is restored and the database is opened again
- **THEN** a pre-migration backup is written and the opened database has every migration applied

### Requirement: Leftover temporary backup files are removed
When the app starts, it SHALL delete temporary files that an interrupted backup left in the backups folder, and the checked copy (with its side files) that an interrupted restore left next to the study database. Temporary files SHALL never be listed as backups.

#### Scenario: Interrupted backup from the last session
- **GIVEN** the backups folder holds a temporary file from a backup that never finished
- **WHEN** the app starts
- **THEN** the temporary file is deleted and the listed backups are unchanged

#### Scenario: Interrupted restore from the last session
- **GIVEN** the checked copy of a backup and its side files were left next to the study database by a restore that never finished
- **WHEN** the app starts
- **THEN** they are deleted and the study database is untouched

### Requirement: A failed restore never loses data
If the safety backup cannot be taken, restore SHALL be refused, the study database SHALL stay open and unchanged and the app SHALL NOT restart. If replacing the study database fails after it was closed, the old file SHALL be left intact and the app SHALL restart once on it.

#### Scenario: Safety backup fails
- **GIVEN** a valid backup and a pre-restore backup that fails to write
- **WHEN** the backup is restored
- **THEN** restore is refused with an error naming the safety backup, the study data is unchanged and the app does not restart

#### Scenario: Replacing the database fails
- **GIVEN** a valid backup and a study database file that cannot be replaced
- **WHEN** the backup is restored
- **THEN** the study database keeps its data and the app restarts once
