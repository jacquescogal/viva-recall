# data-backup Specification

## Purpose

Keeps recent, consistent copies of the study database on the user's machine, taken automatically and on demand, so that study history can be recovered after a bad migration, a crash or a mistake.

## Requirements

### Requirement: Backups are consistent snapshots
A backup SHALL be a complete, openable SQLite copy of the study database as it was at one moment, including every table and the record of applied migrations. Backups SHALL be stored in a `backups` folder inside the app's user-data folder, named `study-<YYYYMMDD-HHMMSS>-<kind>.db` in local time, where kind is daily, quit, manual, pre-migration or pre-restore. A partly written backup SHALL never appear under a backup name.

#### Scenario: Manual backup matches the source
- **GIVEN** a study database with recorded reviews
- **WHEN** a manual backup is created
- **THEN** the backup file opens as a SQLite database with the same number of review records and the same applied migration ids as the source

#### Scenario: Interrupted backup leaves no backup file
- **GIVEN** a backup that fails part-way through writing
- **WHEN** the backups are listed
- **THEN** no entry for the failed backup appears and no temporary file is left behind

### Requirement: Backups can be listed
The app SHALL list its backups with each one's file name, kind, creation time and size in bytes, newest first. Files in the backups folder that do not follow the backup naming pattern SHALL be ignored.

#### Scenario: Newest first
- **GIVEN** a daily backup from yesterday and a manual backup from today
- **WHEN** the backups are listed
- **THEN** the manual backup comes first and both entries show their kind, creation time and size

### Requirement: Daily backup on start and while open
When the app starts, it SHALL take a daily backup if no automatic (daily or quit) backup exists for today's local date. While the app stays open it SHALL repeat this check every hour, so a session that runs past midnight also gets a backup for the new day. Starting the app again on the same day SHALL NOT add another automatic backup.

#### Scenario: First start of the day
- **GIVEN** no automatic backup exists for today
- **WHEN** the app starts
- **THEN** exactly one daily backup is written

#### Scenario: Second start on the same day
- **GIVEN** the app already took today's daily backup
- **WHEN** the app starts again the same day
- **THEN** no new backup is written

### Requirement: Backup on quit
When the app quits it SHALL take a quit backup, which becomes today's automatic backup in place of any earlier daily or quit backup from the same day. The app SHALL wait at most 10 seconds for it; if it fails or times out the error SHALL be logged and the app SHALL still quit.

#### Scenario: Quit replaces today's daily backup
- **GIVEN** a daily backup was taken this morning
- **WHEN** the app quits
- **THEN** one automatic backup remains for today and it is a quit backup

#### Scenario: Failing quit backup does not stop quitting
- **GIVEN** the backups folder cannot be written
- **WHEN** the user quits the app
- **THEN** the error is logged and the app quits

### Requirement: Backup before migrations
When an existing database file has migrations that have not yet been applied, the app SHALL write a pre-migration backup of the file before applying any of them. No pre-migration backup SHALL be written when nothing is pending or when the database is newly created.

#### Scenario: Pending migration
- **GIVEN** a database whose newest applied migration is 13 and an app that has a migration with a higher id
- **WHEN** the database is opened
- **THEN** a pre-migration backup exists whose newest applied migration is 13, and the opened database has the new migration applied

#### Scenario: Nothing pending
- **GIVEN** a database with every migration applied
- **WHEN** the database is opened
- **THEN** no pre-migration backup is written

### Requirement: Backup retention
After each automatic backup the app SHALL keep one automatic backup (the newest) per local day for the most recent `keepDays` days that have automatic backups, and delete older automatic backups. `keepDays` SHALL default to 7 and be limited to 1–60. The newest 3 pre-migration backups SHALL be kept. Manual and pre-restore backups SHALL never be deleted automatically.

#### Scenario: Nine days with a seven-day limit
- **GIVEN** automatic backups for 9 different days, a manual backup and a pre-restore backup, and keepDays 7
- **WHEN** retention runs
- **THEN** the automatic backups of the 7 newest days remain and the manual and pre-restore backups are untouched

#### Scenario: Pre-migration backups
- **GIVEN** 5 pre-migration backups
- **WHEN** retention runs
- **THEN** the 3 newest pre-migration backups remain

#### Scenario: Out-of-range setting
- **GIVEN** a stored keepDays of 0 or 90
- **WHEN** the settings are read
- **THEN** keepDays is 1 or 60 respectively

### Requirement: Backup failures never block the app
A failure to take or prune any backup SHALL be logged and SHALL NOT stop the app from opening, the database from migrating or the user from studying. The most recent failure SHALL be kept so it can be shown to the user later.

#### Scenario: Backups folder is unwritable at startup
- **GIVEN** the backups folder cannot be created
- **WHEN** the app opens an existing database with a pending migration
- **THEN** the migration is applied, the app opens and the failure is recorded
