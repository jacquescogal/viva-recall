## ADDED Requirements

### Requirement: Destructive upgrades need a checked safety backup
An upgrade that deletes the learner's data SHALL run on an existing database only after its pre-migration backup was written and checked: the file exists, passes SQLite's integrity check and holds as many cards as the database. Otherwise no migration SHALL run, the database SHALL be unchanged, and the app SHALL not open; it SHALL say "Couldn't make a safety backup before removing cloze and reverse cards, so nothing was changed" with the reason, and offer Retry and Quit.

#### Scenario: Upgrading a database with cloze and reverse cards
- **GIVEN** a database at the previous migration with a cloze card, a reverse pair and two free cards
- **WHEN** the app opens it and the backup succeeds
- **THEN** a pre-migration backup exists that still holds the cloze card, the reverse pair and their notes, and the opened database holds only the two free cards

#### Scenario: The backup can't be written
- **GIVEN** that database and a backups folder that can't be created
- **WHEN** the app opens it
- **THEN** the message is shown with Retry and Quit, every card is still there and the database is still at the previous migration

#### Scenario: The backup is written but doesn't match
- **GIVEN** a pre-migration backup that is written but holds fewer cards than the database, or fails its integrity check
- **WHEN** the check runs
- **THEN** nothing is deleted and the message is shown

#### Scenario: A failed copy is never kept as a backup
- **GIVEN** three older pre-migration backups and a pre-migration backup that fails its check on three Retries
- **WHEN** the backups are listed and retention runs
- **THEN** no failed copy is under a backup name or in the Backups list or restore list, and the three older backups are all kept

#### Scenario: Retry after fixing the cause
- **GIVEN** the message is shown because the backups folder couldn't be created
- **WHEN** the cause is fixed and the user chooses Retry
- **THEN** the backup is written and checked, the upgrade runs and the app opens

#### Scenario: Quit
- **WHEN** the user chooses Quit
- **THEN** the app quits and the database is unchanged

#### Scenario: Keyboard only
- **WHEN** the message is shown
- **THEN** Retry and Quit can be reached and pressed from the keyboard, Enter choosing Retry and Escape choosing Quit

### Requirement: Upgrade removes cloze and reverse cards
The upgrade SHALL delete every cloze card and every card of a reverse note, with their checks, marks, review history, schedules, tags, repair sessions, generation jobs and appeals, and then the notes themselves, leaving no row that names a deleted card (exam question snapshots excepted). A reverse card whose other card was deleted earlier SHALL be deleted too. Standalone cards SHALL be unchanged.

#### Scenario: Cards and history removed
- **GIVEN** a cloze card, a reverse pair and two free cards, each with checks, marks and reviews
- **WHEN** the upgrade runs
- **THEN** only the two free cards remain, with all their own rows, and a foreign-key and orphan check finds no row naming a deleted card

#### Scenario: A lone reverse card
- **GIVEN** a reverse card whose other card was deleted earlier
- **WHEN** the upgrade runs
- **THEN** it is deleted too

## MODIFIED Requirements

### Requirement: Backup failures never block the app
A failure to take or prune any backup SHALL be logged and SHALL NOT stop the app from opening, the database from migrating or the user from studying, except before an upgrade that deletes data (see "Destructive upgrades need a checked safety backup"). The most recent failure SHALL be kept so it can be shown to the user later.

#### Scenario: Backups folder is unwritable at startup
- **GIVEN** the backups folder cannot be created
- **WHEN** the app opens an existing database with a pending migration that deletes no data
- **THEN** the migration is applied, the app opens and the failure is recorded
