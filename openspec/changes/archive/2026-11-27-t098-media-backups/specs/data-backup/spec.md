## ADDED Requirements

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
When a restore could not find some images, after the restart Settings › Backups SHALL show how many, as "3 images in this backup could not be found" ("1 image" for one), with a Dismiss button that works from the keyboard. The message SHALL stay until dismissed or until another restore.

#### Scenario: File from elsewhere references unknown images
- **GIVEN** a database file chosen from outside the backups folder whose media table lists three images that are in neither the media folder nor the store
- **WHEN** it is restored and the app starts again
- **THEN** the restore succeeds and Settings › Backups shows "3 images in this backup could not be found"

#### Scenario: Dismissing the message
- **WHEN** the user focuses Dismiss with Tab and presses Enter
- **THEN** the message is gone, is not shown again on the next start, and focus moves to Back up now
