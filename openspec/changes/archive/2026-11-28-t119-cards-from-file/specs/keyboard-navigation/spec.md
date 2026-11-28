## ADDED Requirements

### Requirement: Write cards From file keeps focus
On From notes, every From file control SHALL work by keyboard. After a file is read focus SHALL move to the first
section's checkbox; after a refusal, a cancelled dialog or Cancel it SHALL be on From file…; after Use selected, and
after the Undo that reverses it, it SHALL be in the Notes box. Focus SHALL only move when it is on nothing in
particular or still on the control that started the action.

#### Scenario: Pick and use sections by keyboard
- **GIVEN** the user presses Enter on From file… and chooses a file with three sections
- **WHEN** the file has been read
- **THEN** focus is on the first section's checkbox and the sections are announced; Space ticks it, Tab reaches the others, Select all and Use selected, and Enter on Use selected puts focus in the Notes box

#### Scenario: Refused file by keyboard
- **WHEN** the file chosen from From file… is refused
- **THEN** the refusal is shown and announced and focus is on From file…

#### Scenario: Undo Use selected by keyboard
- **GIVEN** Use selected replaced typed notes and focus is in the Notes box
- **WHEN** the user presses Tab, then Enter
- **THEN** Undo is reached first, the typed notes are back and focus is in the Notes box

### Requirement: Write cards From file announces its steps
On From notes, the start of a read, its outcome (sections listed, no file chosen, refused or cancelled), Use selected
and its Undo SHALL each be announced, and so SHALL the running count of ticked characters.

#### Scenario: Sections listed
- **WHEN** a picked file with three sections has been read
- **THEN** it is announced with its number of sections and characters

### Requirement: Write cards Generate keeps focus
On From notes, when Generate finishes focus SHALL move to the first new draft's Question field, or back to Generate
when it failed, provided focus was lost (Generate is unavailable while it runs) or is still on Generate.

#### Scenario: Generate from the keyboard
- **WHEN** the user presses Enter on Generate and drafts arrive
- **THEN** focus is in the first new draft's Question field

#### Scenario: Generate fails
- **WHEN** the user presses Enter on Generate and it fails
- **THEN** the error is shown and focus is on Generate

## MODIFIED Requirements

### Requirement: Write cards draft controls in order
On From notes, Tab SHALL reach the deck picker, the Notes field, the Undo for Use selected while it is offered, From
file… (and Cancel while a file is read), then
while a file's sections are listed Select all, each section's checkbox in order and Use selected, then the draft
type bar (one stop), Generate, Keep all and Discard all, then for each draft in order its Question, its answer or
option fields, Keep and Discard.

#### Scenario: Tab through drafts
- **GIVEN** From notes shows two drafts
- **WHEN** the user Tabs from the Notes field
- **THEN** focus reaches each of those controls once, in that order

#### Scenario: Tab through a file's sections
- **GIVEN** From notes lists a picked file's three sections
- **WHEN** the user Tabs from From file…
- **THEN** focus reaches Select all, the three section checkboxes in order and Use selected, then the draft type bar
