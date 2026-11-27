## ADDED Requirements

### Requirement: Write cards card types
The Write cards card type bar SHALL offer exactly two card types, Free text and Multiple choice, as one segmented
control. Write cards SHALL offer no cloze type, no Passage or Extra field and no option to also make a reverse card;
every Submit in Free text mode SHALL save one standalone card.

#### Scenario: Tabbing through the card types
- **WHEN** the user Tabs to the card type bar and moves through it with the arrow keys
- **THEN** it offers Free text and Multiple choice only, and no Cloze type

#### Scenario: No reverse checkbox
- **WHEN** the user Tabs through the Free text form
- **THEN** no "Also make the reverse card" checkbox is reached or shown

#### Scenario: One card per Submit
- **WHEN** the user submits a free-text question and answer
- **THEN** one standalone card is created

### Requirement: Tags on written cards
Write cards SHALL have a Tags field taking space-separated tags. Every card Submit creates (free text or multiple choice) SHALL get those tags, saved together with the card. The field SHALL stay filled after Submit and across switching card type until the user changes it. A tag list breaking the tag rules SHALL show its problem under the field and disable Submit.

#### Scenario: Tags stay for the next cards
- **GIVEN** Tags "bio ch-4"
- **WHEN** three cards are written in a row
- **THEN** all three cards have both tags and the Tags field still shows "bio ch-4"

#### Scenario: Tags on a multiple-choice card
- **GIVEN** Tags "bio" and a valid multiple-choice card
- **WHEN** the card is submitted
- **THEN** the card has the tag bio

#### Scenario: An invalid tag
- **GIVEN** Tags with a tag longer than 40 characters
- **THEN** the field shows the problem, Submit is disabled and nothing is saved

### Requirement: Card page images reach Study
An image added to an existing free-text card's Answer on the card page and saved SHALL be part of the saved text, so the card shows it wherever its text is shown.

#### Scenario: Image in a free-text answer
- **GIVEN** an existing free-text card's Edit card tab
- **WHEN** an image is added to the Answer with Insert image… and the card is saved
- **THEN** Study shows the image in the answer when that card's result is shown

## MODIFIED Requirements

### Requirement: Add images while writing a card
The question and answer fields of Write cards (Question, Answer) and of the card page edit forms SHALL accept a pasted image and a dropped image file; multiple-choice option rows SHALL NOT. Each image SHALL be stored and its reference `![](media:<hash>)` inserted at the field's caret as it is once stored, replacing any selection; text typed meanwhile is kept. Images SHALL be allowed in questions and answers alike. A paste without files stays a text paste.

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

### Requirement: Preview the card draft
Each editor with image fields SHALL have a Preview toggle that, while on, shows the draft of each field drawn as the card will show it (formatting, maths and images) and follows edits as they are typed. Turning the preview off SHALL hide it; the draft text is unchanged either way.

#### Scenario: Preview shows the pasted image
- **GIVEN** Write cards with an image pasted into the Question
- **WHEN** the user turns Preview on
- **THEN** the preview shows the image loaded from the store, and maths in the Answer drawn as maths

#### Scenario: Cloze preview
- **WHEN** Preview is on in Write cards with a Question holding `{{c1::Paris}}`
- **THEN** the preview shows the text as written, with no gap filled in or highlighted


## REMOVED Requirements

### Requirement: Write cloze cards
**Reason**: Cloze cards are no longer supported (R-040); Write cards offers no Cloze type.
**Migration**: Write the fact as a free-text question and answer. Existing cloze cards are deleted by a later step.

### Requirement: Also make the reverse card
**Reason**: Reverse cards are no longer supported (R-040); Write cards has no reverse checkbox.
**Migration**: Write a second free-text card that asks the other way round, if wanted.

### Requirement: Write cards tags
**Reason**: Replaced by "Tags on written cards": Write cards no longer makes both-ways or cloze cards.
**Migration**: None; tags work as before on free-text and multiple-choice cards.

### Requirement: Images added on the card page reach Study
**Reason**: Replaced by "Card page images reach Study": its example used a cloze card's Extra, which no longer exists.
**Migration**: None.
