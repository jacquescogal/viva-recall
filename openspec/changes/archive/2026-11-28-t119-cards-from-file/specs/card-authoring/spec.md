## ADDED Requirements

### Requirement: Write cards from a file
Write cards' From notes view SHALL offer "From file…" below the Notes box. From file… SHALL open the system's open
dialog and read the chosen file; while it reads, the view SHALL say so and offer Cancel. Picking a file SHALL NOT
change the Notes box. Starting a pick SHALL drop any earlier file's sections, so a cancelled dialog or Cancel leaves
none listed.

#### Scenario: Cancel a read
- **GIVEN** a picked file is being read
- **WHEN** the user presses Cancel
- **THEN** the view returns to idle, the read's answer is ignored and the Notes box is unchanged

#### Scenario: Dialog cancelled
- **GIVEN** an earlier file's sections are listed
- **WHEN** the user presses From file… and cancels the dialog
- **THEN** no sections are listed and the Notes box is unchanged

### Requirement: From file limits are stated
Next to From file…, From notes SHALL state the accepted types and limits as "<types>, up to 20 MB and 20,000
characters of text.", where <types> lists the readable formats in the order PDF,
Word, slides, text, Markdown, leaving out any that can't be read.

#### Scenario: Limits with PDF
- **WHEN** the From notes view shows and PDF can be read
- **THEN** next to From file… it reads "PDF, Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text."

#### Scenario: Limits before PDF can be read
- **WHEN** the From notes view shows and PDF can't be read yet
- **THEN** next to From file… it reads "Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text."

### Requirement: Source text stays in memory
A picked file's text SHALL be kept only in the From notes view's memory, and no card SHALL keep the file's name,
path or text.

#### Scenario: Keep a draft made from a file
- **GIVEN** drafts generated from a picked file's sections
- **WHEN** a draft is kept
- **THEN** the saved card holds only the draft's question and answer, with nothing naming the file

### Requirement: Source section list
After a file is read, From notes SHALL list its sections in file order, each with a checkbox showing its label and
character count, none ticked, plus a "Select all" checkbox and a running count of the ticked sections' characters
against the 20,000 limit.

#### Scenario: Select all
- **WHEN** the user ticks Select all
- **THEN** every section is ticked and the count gives their characters, and unticking it clears them all

### Requirement: Use selected sections
"Use selected" SHALL put the ticked sections' text, in file order and separated by a blank line, into the Notes box
(replacing its text), where it stays editable, and close the section list. It SHALL be disabled while nothing is
ticked, and while the ticked text is over 20,000 characters, with a message giving the limit. It SHALL NOT remove
the Undo offered after Discard all. The status it announces SHALL NOT name the file.

#### Scenario: Two of three sections
- **GIVEN** a picked .md file with 3 sections
- **WHEN** the user ticks two of them and activates Use selected
- **THEN** the Notes box holds those two sections' text and Generate is enabled

#### Scenario: Over the run limit
- **GIVEN** ticked sections with more than 20,000 characters together
- **WHEN** the count shows
- **THEN** Use selected is disabled and the message gives the 20,000 character limit

### Requirement: Undo Use selected
When Use selected replaces Notes text that was not blank, From notes SHALL offer Undo next to the Notes box and
announce "Notes replaced by <n> sections. Undo restores what you typed." Undo SHALL restore the earlier text exactly.
It SHALL stay offered until the Notes text is edited, Generate is pressed or another file is picked. No Undo SHALL be
offered when the Notes box was blank.

#### Scenario: Undo restores typed notes
- **GIVEN** the user typed notes, then used two sections of a file
- **WHEN** the user activates Undo
- **THEN** the Notes box holds exactly the typed notes again and Undo is gone

#### Scenario: Editing ends the offer
- **GIVEN** Undo is offered after Use selected
- **WHEN** the user edits the Notes text
- **THEN** Undo is no longer offered

#### Scenario: Draft undo survives
- **GIVEN** Undo is offered after Discard all
- **WHEN** the user uses sections of a file
- **THEN** the drafts' Undo is still offered and still restores the drafts

### Requirement: Refused source files leave the notes alone
A file that is refused or can't be read SHALL show the refusal's message inline in From notes, and the Notes box
SHALL stay as it was.

#### Scenario: File over a limit
- **GIVEN** a file over 20 MB, or with more than 20,000 characters of text
- **WHEN** it is picked
- **THEN** an inline message names the limit and the Notes box is unchanged
