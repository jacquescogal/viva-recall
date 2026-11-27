## MODIFIED Requirements

### Requirement: Package import from the panel
Import SHALL commit with the chosen options, history checkbox and mode, showing a busy state with the panel's
actions disabled. Unchecked, the cards SHALL arrive new; checked, with their replayed schedule and history. Then the
Library SHALL show the deck and a summary: cards, history entries kept or left out by the cap, images, duplicates,
suspended cards. An import SHALL never navigate: finishing on another screen, it SHALL be announced and its summary
shown on the next Library visit.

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

#### Scenario: Import finishes on another screen
- **GIVEN** an import is committing and the user has gone to Write cards and typed a draft
- **WHEN** the import finishes
- **THEN** Write cards stays shown with the draft intact and focus where it was, "Deck package import finished" is
  announced, and the summary is the Library's flash on its next visit

### Requirement: Package import preview in the panel
The preview SHALL show the cards to import and new decks, tags, images and history entries; each note type with
question and answer field choices; skipped notes and cards with reasons, cloze notes and reverse cards counted as not
supported; samples drawn with maths and images; "Bring review history", on by default; and the two import modes.
Changing a field choice or the fallback deck SHALL re-plan; quick changes SHALL be planned once, with the latest.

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

#### Scenario: Quick changes
- **WHEN** the question field is changed three times in quick succession
- **THEN** the preview is planned once, with the last choice

### Requirement: Package import errors and cancelling in the panel
A package over a limit (500 MB file, 50,000 cards, 1 GB unpacked) or in a format that can't be read SHALL be
explained inline, importing nothing. Cancel, or a time limit passing, while opening, re-planning or reading a sample
image SHALL close the package; the panel SHALL say so at once and offer to choose the package again. Closing the
panel SHALL close the package.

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

#### Scenario: Sample image read passes its time limit
- **WHEN** reading a sample image for the preview passes its time limit
- **THEN** the panel says at once why the package was closed and focus is on "Choose deck package…"
