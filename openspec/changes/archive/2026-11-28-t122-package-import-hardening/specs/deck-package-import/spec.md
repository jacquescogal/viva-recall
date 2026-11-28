## ADDED Requirements

### Requirement: Opening refused while a package import commits
While a deck package (.apkg) import is being committed, opening a package SHALL be refused with a readable message,
before any file dialog is shown. The refusal SHALL NOT stop, close or slow the commit, which SHALL complete and
report its summary. Nothing but the commit's own request SHALL stop it: a cancel or close from any other request
SHALL leave it and its package open, and no sample image SHALL be read from the package while it runs.

#### Scenario: Open while committing
- **GIVEN** a package commit in progress
- **WHEN** packageImport:open is called
- **THEN** it is refused with a message saying an import is still being committed, no file dialog is shown, and the
  commit completes with its cards stored

#### Scenario: Returning to the Library mid-commit
- **GIVEN** the user started an import, left the Library mid-commit and came back
- **WHEN** they choose a deck package again before the commit has finished
- **THEN** the panel says an import is still being committed, and the first import still finishes and is announced

#### Scenario: Another request cancels mid-commit
- **GIVEN** a package commit in progress
- **WHEN** another panel (or a stale one) cancels or closes the package import, or asks for a sample image
- **THEN** the commit completes with its cards stored, and the image request is answered with no image

#### Scenario: The commit's own request cancels it
- **GIVEN** a package commit in progress, not yet in its transaction
- **WHEN** a cancel bringing that commit's cancel token arrives
- **THEN** the commit is refused as cancelled and nothing from it is stored

### Requirement: Imported lapses count toward leech status
A card imported with review history SHALL carry the lapses of its replayed history, and SHALL be a leech when those
lapses reach the leech threshold, as for lapses rated in the app.

#### Scenario: History with relearning lapses
- **GIVEN** a package card whose history has it forgotten in review (rated Again) as many times as the leech threshold
- **WHEN** it is committed with history on in manual mode
- **THEN** the card's lapses equal those Again ratings and it is shown as a leech

### Requirement: Import announcements never lost
Each import summary that finishes away from the Library SHALL be announced, including one identical to an earlier
summary. The Library's restore notice SHALL be announced without replacing an import summary announced on the same
visit, and SHALL be announced only once per notice, not on every Library visit.

#### Scenario: Two identical summaries
- **GIVEN** two imports with identical summaries finishing while the user is away from the Library
- **WHEN** each finishes
- **THEN** each is announced

#### Scenario: Restore notice after an import summary
- **GIVEN** an import summary was announced while the user was on another screen, and a restore notice is pending
- **WHEN** the user goes to the Library and the restore notice is announced
- **THEN** the import summary's announcement is still in the announcement region alongside the restore notice

#### Scenario: Second Library visit
- **GIVEN** the restore notice was announced on a Library visit
- **WHEN** the user leaves the Library and comes back while the notice still shows
- **THEN** it is not announced again

### Requirement: Package closed by a sample image read
When reading a sample image closes the open package (its time limit passed), the panel SHALL show the closed state
with the reason at once, even if a re-plan was started since. It SHALL NOT do so for a package it no longer shows (a
newer one was opened, or the panel was cancelled or reset), nor while an import is committing, whose own result is
shown.

#### Scenario: Image read closes the package during a re-plan
- **GIVEN** a sample image read is pending and the user changes a field mapping, starting a re-plan
- **WHEN** the image read passes its time limit and closes the package
- **THEN** the panel shows the package closed with the reason, focus is on "Choose deck package…", and the re-plan's
  later answer changes nothing
