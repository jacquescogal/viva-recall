## ADDED Requirements

### Requirement: Add images while writing a card
The question and answer fields of Write cards (Question, Answer, Passage, Extra) and of the card page edit forms SHALL accept a pasted image and a dropped image file; multiple-choice option rows SHALL NOT. Each image SHALL be stored and its reference `![](media:<hash>)` inserted at the field's caret as it is once stored, replacing any selection; text typed meanwhile is kept. Images SHALL be allowed in questions and answers alike. A paste without files stays a text paste.

#### Scenario: Paste a PNG into the question
- **GIVEN** Write cards with the caret in the Question
- **WHEN** a PNG image is pasted
- **THEN** a reference `![](media:<hash>)` to the stored image is inserted at the caret and the caret is after it

#### Scenario: Drop an image file into the answer
- **WHEN** a JPEG file is dropped on the Answer
- **THEN** a reference to the stored image is inserted at the Answer's caret, and the answer is not refused for holding an image

#### Scenario: Typing while the image is being added
- **GIVEN** the caret after "a" in a field holding "ab", and a pasted image still being stored
- **WHEN** the user types "X" before the store answers
- **THEN** the field stays editable, and once stored it holds "aX", the reference, then "b"

#### Scenario: Multiple-choice options take no images
- **WHEN** an image is pasted into a multiple-choice option row
- **THEN** no image is stored or inserted; the card's Question takes images as other questions do

#### Scenario: Text paste unchanged
- **WHEN** plain text is pasted into a writing field
- **THEN** the text is pasted as before and nothing is stored

### Requirement: Insert image from a file
Each editor with image fields SHALL have an "Insert image…" button that opens the system file dialog for PNG, JPEG, GIF and WebP files. The chosen image SHALL be stored and its reference inserted at the caret of the editor's field that last had focus (its first field when none had), and focus SHALL return to that field with the caret after the reference. Cancelling the dialog SHALL insert nothing.

#### Scenario: Insert into the field that last had focus
- **GIVEN** Write cards where the Answer had focus last
- **WHEN** the user Tabs to "Insert image…", presses Enter and chooses a PNG file
- **THEN** the reference is inserted into the Answer and focus is back in the Answer, after the reference

#### Scenario: Dialog cancelled
- **WHEN** the user presses "Insert image…" and cancels the dialog
- **THEN** no text changes and nothing is stored

### Requirement: Refused images insert nothing
A pasted, dropped or chosen file that is not a PNG, JPEG, GIF or WebP image, that is over 5 MB, or that the image store refuses SHALL insert nothing, and the editor SHALL show a message, announced to assistive technology, saying why. When several files are pasted or dropped together and any is refused, none SHALL be inserted. The message SHALL clear when the next image is added.

#### Scenario: Non-image file dropped
- **WHEN** a PDF file is dropped on the Question
- **THEN** the Question is unchanged, nothing is sent to the store, and an alert says that only PNG, JPEG, GIF or WebP images can be used

#### Scenario: Image over the limit pasted
- **WHEN** a PNG larger than 5 MB is pasted into the Answer
- **THEN** the Answer is unchanged and an alert says "Image is larger than 5 MB"

### Requirement: Preview the card draft
Each editor with image fields SHALL have a Preview toggle that, while on, shows the draft of each field drawn as the card will show it (formatting, maths and images) and follows edits as they are typed. The cloze editors SHALL show the passage with every gap filled in, then the extra. Turning the preview off SHALL hide it; the draft text is unchanged either way.

#### Scenario: Preview shows the pasted image
- **GIVEN** Write cards with an image pasted into the Question
- **WHEN** the user turns Preview on
- **THEN** the preview shows the image loaded from the store, and maths in the Answer drawn as maths

#### Scenario: Cloze preview
- **WHEN** Preview is on in a cloze editor with a passage holding `{{c1::Paris}}` and an extra holding an image
- **THEN** the preview shows the passage with "Paris" filled in and the extra's image

### Requirement: Images added on the card page reach Study
An image added to an existing card on the card page and saved SHALL be part of the saved text, so the card shows it wherever its text is shown.

#### Scenario: Image in a cloze extra
- **GIVEN** an existing cloze card's Edit card tab
- **WHEN** an image is added to the Extra and the passage is saved
- **THEN** Study shows the image with the extra when that card is revealed
