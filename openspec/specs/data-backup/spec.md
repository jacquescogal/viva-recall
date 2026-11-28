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
A failure to take or prune any backup SHALL be logged and SHALL NOT stop the app from opening, the database from migrating or the user from studying, except before an upgrade that deletes data (see "Destructive upgrades need a checked safety backup"). The most recent failure SHALL be kept so it can be shown to the user later.

#### Scenario: Backups folder is unwritable at startup
- **GIVEN** the backups folder cannot be created
- **WHEN** the app opens an existing database with a pending migration that deletes no data
- **THEN** the migration is applied, the app opens and the failure is recorded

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

### Requirement: Backups include card images
After a backup is written, every image its media table lists that the shared image store in the backups folder lacks SHALL be copied there from the media folder, named by its hash and written completely or not at all. At every start the store SHALL be brought up to date for every listed backup. A failure to copy images SHALL be logged and recorded like other backup failures, SHALL keep the backup file and SHALL NOT block the app.

#### Scenario: Manual backup stores the card's image
- **GIVEN** a card whose question references a stored image
- **WHEN** a manual backup is taken
- **THEN** the backups folder's image store holds a file with that image's bytes under its hash

#### Scenario: Copying images fails
- **GIVEN** the image store cannot be written
- **WHEN** a backup runs
- **THEN** the backup file is written, the failure is recorded as the last backup problem and the app keeps working

### Requirement: Backup image store is pruned with the backups
After retention deletes backups, the app SHALL delete every image in the store that no remaining backup's media table lists. If any remaining backup cannot be read, no image SHALL be deleted from the store.

#### Scenario: Shared image survives pruning
- **GIVEN** two backups that both list image A and an older automatic backup that alone lists image B
- **WHEN** retention prunes the older backup
- **THEN** image A stays in the store and image B is removed from it

### Requirement: Restore brings back card images
After the chosen file passes its checks and the safety backup is taken, and before the study database is replaced, every image the file's media table lists SHALL be placed in the media folder, from the media folder itself or the backups' image store. Images found in neither SHALL be counted and the restore SHALL still go ahead. A restore SHALL NOT delete any file from the media folder.

#### Scenario: Restore after the media folder is lost
- **GIVEN** a manual backup of a card with an image, after which the media folder is deleted
- **WHEN** the backup is restored and the app starts again
- **THEN** the image is back in the media folder and is shown on the card

#### Scenario: Restore after the sweep removed an image
- **GIVEN** a backup of a card with an image, after which the card was deleted and the start-up sweep removed the image
- **WHEN** the backup is restored
- **THEN** the image is copied back from the backups' image store into the media folder

#### Scenario: Other images are left alone
- **GIVEN** a media folder holding an image the restored file does not list
- **WHEN** the file is restored
- **THEN** that image's file is still in the media folder

### Requirement: Missing images are reported after a restore
When a restore could not find some images that the restored file's cards or exam answers reference, after the restart Settings › Backups SHALL show how many, as "3 images in this backup could not be found" ("1 image" for one), with a Dismiss button that works from the keyboard. Listed images nothing references SHALL NOT be counted, unless the file's references can't be read. The message SHALL stay until dismissed or until another restore.

#### Scenario: File from elsewhere references unknown images
- **GIVEN** a database file chosen from outside the backups folder whose cards reference three images that are in neither the media folder nor the store
- **WHEN** it is restored and the app starts again
- **THEN** the restore succeeds and Settings › Backups shows "3 images in this backup could not be found"

#### Scenario: Unreferenced listed images are not counted
- **GIVEN** a database file whose media table lists two images found nowhere, only one of which a card references
- **WHEN** it is restored
- **THEN** the notice says "1 image in this backup could not be found"

#### Scenario: Dismissing the message
- **WHEN** the user focuses Dismiss with Tab and presses Enter
- **THEN** the message is gone, is not shown again on the next start, and focus moves to Back up now

### Requirement: Destructive upgrades need a checked safety backup
An upgrade that deletes the learner's data SHALL run on an existing database only after its pre-migration backup was written and checked: the file exists, passes SQLite's integrity check and holds as many cards as the database. Otherwise no migration SHALL run, the database SHALL be unchanged, and the app SHALL not open; it SHALL say "Couldn't make a safety backup before <what the upgrade removes>, so nothing was changed" with the reason, and offer Retry and Quit.

#### Scenario: Upgrading a database with cloze and reverse cards
- **GIVEN** a database at the previous migration with a cloze card, a reverse pair and two free cards
- **WHEN** the app opens it and the backup succeeds
- **THEN** a pre-migration backup exists that still holds the cloze card, the reverse pair and their notes, and the opened database holds only the two free cards

#### Scenario: The backup can't be written
- **GIVEN** that database and a backups folder that can't be created
- **WHEN** the app opens it
- **THEN** "Couldn't make a safety backup before removing cloze and reverse cards, so nothing was changed" is shown with Retry and Quit, every card is still there and the database is still at the previous migration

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

### Requirement: Damaged store images are replaced
When a backup or a start brings the image store up to date and the media folder holds an intact image (its bytes match its hash), a store file already under that hash SHALL be checked against the hash and replaced with the media folder's bytes if it doesn't match. A store file whose image is missing or damaged in the media folder SHALL be left as it is.

#### Scenario: Damaged store copy is replaced
- **GIVEN** a store file under an image's hash whose bytes are damaged, while the media folder's copy of that image is intact
- **WHEN** a backup runs
- **THEN** the store file under that hash holds bytes matching the media folder's image

#### Scenario: Store copy kept when the live image is damaged
- **GIVEN** a store file under an image's hash, while the media folder's copy of that image is damaged
- **WHEN** a backup runs
- **THEN** the store file is unchanged

### Requirement: Store prune handles each file on its own
When the image store is pruned, each store file SHALL be examined and deleted on its own. A file that can't be examined or deleted SHALL be recorded as a backup problem, and the other files SHALL still be processed.

#### Scenario: One file that can't be deleted
- **GIVEN** a store holding two images no backup lists, the first of which can't be deleted
- **WHEN** the store is pruned
- **THEN** the second image is removed, and the failure is recorded as the last backup problem

### Requirement: Backup files that can't be examined stop store deletes
A file in the backups folder with a backup's name that can't be examined at all SHALL count as a backup that cannot be read, so no image is deleted from the store.

#### Scenario: A backup file that can't be examined
- **GIVEN** a file in the backups folder with a backup's name that can't be examined, and a store image no readable backup lists
- **WHEN** the store is pruned
- **THEN** no image is deleted from the store and the problem is recorded

### Requirement: Restore notice on the opening screen
After a restore that could not find some images, the same message as in Settings › Backups SHALL also show at the top of the Library, the screen the app opens on, with a Dismiss button, and SHALL be announced politely. Showing it SHALL NOT move focus or change the screen. Dismissing it in either place SHALL remove it from both. Dismissing it on the Library SHALL put focus on the Library's main heading.

#### Scenario: Notice on the opening screen
- **GIVEN** a restore that could not find three images
- **WHEN** the app next opens
- **THEN** the Library shows "3 images in this backup could not be found" with a Dismiss button, focus is not on the notice, and the Library is still the screen shown

#### Scenario: Dismissing on the Library
- **WHEN** the user focuses the Library notice's Dismiss with Tab and presses Enter
- **THEN** the message is gone from the Library and from Settings › Backups, is not shown on the next start, and focus is on the Library's main heading
