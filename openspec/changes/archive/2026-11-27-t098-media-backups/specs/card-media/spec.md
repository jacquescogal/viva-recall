## MODIFIED Requirements

### Requirement: Orphan sweep at start-up
At every start the app SHALL remove each stored image, file and row, that no card question, answer or multiple-choice option, no note field and no exam question or option snapshot references and that was added more than 24 hours ago. A referenced image SHALL be kept whatever its added time, including one restored from a backup, and an image added in the last 24 hours SHALL be kept, so an image in an unsaved draft survives a restart.

#### Scenario: Only the old unreferenced image is removed
- **WHEN** the start-up sweep runs with one image referenced by a card, one unreferenced image added more than 24 hours ago and one unreferenced image added in the last hour
- **THEN** only the old unreferenced image's file and row are removed

#### Scenario: References inside notes and code
- **WHEN** an old image is referenced only by a note's field, and another old image only appears inside inline code in a card
- **THEN** the sweep keeps the image the note references and removes the one that appears only inside code

#### Scenario: References in options and exam snapshots
- **WHEN** an old image is referenced only by a multiple-choice card's option, and another only by an exam answer's option snapshot
- **THEN** the sweep keeps both images

#### Scenario: Restored images with old added times
- **GIVEN** a backup restored whose media rows were added more than 24 hours ago
- **WHEN** the first start-up sweep after the restore runs
- **THEN** the images the restored cards reference are kept and only unreferenced old ones are removed
