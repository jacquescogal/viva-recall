## ADDED Requirements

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

## MODIFIED Requirements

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
