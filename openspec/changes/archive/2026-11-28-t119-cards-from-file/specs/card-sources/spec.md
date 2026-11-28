## ADDED Requirements

### Requirement: Source files are chosen in the system dialog
The system SHALL let the user choose a source file only through the system's open dialog, shown by the app itself
and filtered to the supported file types; the screen asking for a file SHALL NOT be able to name a path. A cancelled
dialog SHALL read nothing. The answer SHALL hold the file's name (never its folder), its kind, its sections and its
character count.

#### Scenario: Pick a Markdown file
- **GIVEN** the user chooses notes.md in the dialog
- **WHEN** the file has been read
- **THEN** the answer holds "notes.md", its kind and its sections, and no path

#### Scenario: Dialog cancelled
- **WHEN** the user cancels the dialog
- **THEN** nothing is read and the answer is that no file was chosen

#### Scenario: A path from the screen is refused
- **WHEN** a request to choose a source file arrives carrying a path
- **THEN** it is refused as invalid and nothing is read

### Requirement: Cancelling a source file read
The system SHALL let the user cancel a source file read that is in progress, or one whose dialog is still showing;
the read SHALL then be refused as cancelled and its reader stopped. Choosing another file SHALL cancel a read still
in progress.

#### Scenario: Cancel while reading
- **GIVEN** a chosen file is being read
- **WHEN** the user cancels
- **THEN** the read is refused as cancelled

#### Scenario: Cancel while the dialog is showing
- **GIVEN** the dialog is showing
- **WHEN** a cancel arrives and the user then chooses a file
- **THEN** the file is not read and the read is refused as cancelled

### Requirement: Only a refusal's message is shown
When a source file is refused, the system SHALL pass on only the refusal's user-facing message and its kind, never
its cause or any detail from the reader. A failure that is not a refusal SHALL be shown as "This file can’t be read."

#### Scenario: Refusal with a cause
- **GIVEN** a file the reader refuses as damaged, with a technical detail
- **WHEN** the refusal reaches the screen
- **THEN** only its message is shown

#### Scenario: Unexpected failure
- **GIVEN** a read that fails with an internal error naming a path
- **WHEN** the failure reaches the screen
- **THEN** it reads "This file can’t be read." and names no path
