## ADDED Requirements

### Requirement: Deck package choice in the import panel
The import panel SHALL offer "Choose deck package…" next to the delimited file field. Activating it SHALL ask for
the file in a dialog shown by the app's main side (the panel never sends a path or file bytes), then open the
package with progress and a Cancel button. A cancelled dialog SHALL change nothing. All text SHALL call the format a
"deck package (.apkg)" and name no other app.

#### Scenario: Package picked
- **GIVEN** the import panel is open
- **WHEN** the user activates "Choose deck package…" and picks a package
- **THEN** progress with a Cancel button is shown while it opens, then the package's preview with its file name

#### Scenario: Dialog cancelled
- **WHEN** the user activates "Choose deck package…" and cancels the dialog
- **THEN** the panel is as it was and nothing is opened

### Requirement: Package import preview in the panel
The preview SHALL show the cards to import and the new decks, tags, images and history entries; each note type with
question and answer field choices; skipped notes and cards with their reasons, cloze notes and reverse cards counted
as not supported; sample cards drawn formatted with their maths and images; a "Bring review history" checkbox, on by
default; and the two import modes. Changing a field choice or the fallback deck SHALL re-plan the preview.

#### Scenario: Preview of a package
- **GIVEN** a package with two notes in Bio::Cells, one with a three-answer history, maths and an image, the other
  with a reverse card
- **WHEN** it is opened in the panel
- **THEN** the preview counts two cards, two new decks, one image and three history entries, shows the Basic note
  type mapped Front to question and Back to answer, says one reverse card is skipped because reverse cards aren't
  supported, and draws the samples with the maths typeset and the image shown

#### Scenario: Field choice changed
- **GIVEN** the preview of that package
- **WHEN** the note type's question field is changed to Back
- **THEN** the preview is re-planned with progress and the samples ask the Back field

### Requirement: Package preview images
A sample image SHALL be drawn from the media store when it is already stored, else read again from the open package
and checked against its hash for the preview only; nothing SHALL be stored before the import is committed. A sample
image that can't be read SHALL be drawn as a placeholder saying it isn't shown in the preview.

#### Scenario: Image not yet stored
- **GIVEN** a package sample referencing an image that is not in the media store
- **WHEN** the preview is shown
- **THEN** the image is drawn and the media store still doesn't hold it

#### Scenario: Image that can't be read
- **GIVEN** a sample image the package can no longer give back
- **WHEN** the preview is shown
- **THEN** a placeholder says the image isn't shown in the preview

### Requirement: Package import from the panel
Import SHALL commit with the chosen options, the history checkbox and the chosen mode, showing a busy state with the
panel's actions disabled. Unchecked, the cards SHALL arrive new; checked, with their replayed schedule and history.
Afterwards the panel SHALL close and the Library SHALL show the deck and a summary: cards imported, history entries
kept, images, duplicates and suspended cards, and history entries left out by the per-import cap.

#### Scenario: History off
- **GIVEN** the preview with "Bring review history" unchecked
- **WHEN** Import as manual is confirmed
- **THEN** two new cards are imported with no review-log entries and the summary says two cards and no history

#### Scenario: History on
- **GIVEN** the preview with "Bring review history" checked
- **WHEN** Import as manual is confirmed
- **THEN** the card with history has its three entries and replayed schedule, and the summary says two cards and
  three history entries

#### Scenario: Panel kept open while importing
- **WHEN** the user presses Close, Esc or "Close import", or picks a delimited file, while an import is committing
- **THEN** the panel stays open with focus on the pressed Import button, and the import's summary is shown when it
  ends

#### Scenario: History over the cap
- **WHEN** an import leaves out history entries past the per-import cap
- **THEN** the summary says how many entries were left out

### Requirement: Package import errors and cancelling in the panel
A package that is over a limit (500 MB file, 50,000 cards, 1 GB unpacked) or in a format that can't be read SHALL be
explained inline, importing nothing. Cancel, or a time limit passing, while opening or re-planning SHALL close the
package; the panel SHALL say so and offer to choose the package again. Closing the panel SHALL close the package.

#### Scenario: Package over the size limit
- **WHEN** a package file over 500 MB is picked
- **THEN** an inline message says it is too large to import and nothing is imported

#### Scenario: Unreadable file
- **WHEN** a file that isn't a deck package (.apkg) is picked
- **THEN** an inline message says it can't be read as a deck package (.apkg) and nothing is imported

#### Scenario: Cancelled while opening
- **WHEN** the user presses Cancel while a package opens
- **THEN** the package is closed, the panel says the import was cancelled and "Choose deck package…" opens one again

#### Scenario: Cancelled while the file dialog shows
- **WHEN** a cancel arrives while the file dialog is still showing and a file is then picked
- **THEN** that package is not opened and the open is refused as cancelled

### Requirement: One package import session at a time
Opening a package SHALL stop and close any open still in flight, so only one package worker remains, and the
panel SHALL ignore its button while an open is in flight. A successful commit SHALL close the package and stop its
worker.

#### Scenario: Two quick opens
- **WHEN** a package is opened twice in quick succession
- **THEN** once both opens have settled only one package worker is running, and the first open is rejected as
  cancelled

#### Scenario: Worker stopped after import
- **WHEN** an import is committed successfully
- **THEN** the package is closed and no package worker is running
