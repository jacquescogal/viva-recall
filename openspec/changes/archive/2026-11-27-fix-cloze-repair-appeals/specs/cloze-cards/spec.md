## MODIFIED Requirements

### Requirement: Cloze cards are edited through their note
Editing the text of one card of a cloze note directly SHALL be refused with a message to edit the note instead, and SHALL change nothing. Repair and appeal fixes to a cloze card's question or answer SHALL change the note's passage instead, through the same cloze note edit.

#### Scenario: Card text edit refused
- **WHEN** the text of one card of a cloze note is edited directly
- **THEN** it is refused with a message to edit the note instead

#### Scenario: Repair fix changes the passage
- **WHEN** a repair fix to a cloze card's question is applied
- **THEN** the note's passage changes and its cards are re-derived from it, without the refusal

## ADDED Requirements

### Requirement: Replacing a passage's hidden texts
The app SHALL be able to replace the texts of all of a passage's hidden spans, in passage order, keeping each gap's number and hint and the text around the gaps. It SHALL refuse when the number of texts differs from the number of hidden spans, a text is blank or would open or close a gap, or the passage is invalid.

#### Scenario: Hidden texts replaced with hints kept
- **WHEN** the hidden texts of "{{c1::Paris::city}} is in {{c2::France}}" are replaced with "Lyon" and "Gaul"
- **THEN** the passage is "{{c1::Lyon::city}} is in {{c2::Gaul}}"

#### Scenario: Wrong number of texts refused
- **WHEN** the hidden texts of "{{c1::a}} and {{c2::b}}" are replaced with one text
- **THEN** it is refused
