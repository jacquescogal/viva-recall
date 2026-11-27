# cloze-cards Specification

## Purpose

Lets the learner write a passage with numbered hidden spans ({{c1::text}}, with an optional hint), turning each gap number into a free-text card whose answer is the hidden text, and keeps those cards in step when the passage is edited.

## Requirements

### Requirement: Cloze passage syntax
A cloze passage SHALL mark gaps as `{{cN::text}}` or `{{cN::text::hint}}`, where N is a gap number from 1 to 999. A number MAY appear in several gaps. Text and hint SHALL be trimmed; an empty hint SHALL count as no hint. A passage SHALL be refused with a readable error naming the problem when it has no gaps, a gap inside another gap, a gap with empty text, a gap that is never closed, a gap number out of range, or more than 20 different gap numbers.

#### Scenario: Gaps by number
- **WHEN** the passage "The {{c1::mitochondria}} makes {{c2::ATP::energy molecule}} and {{c1::heat}}" is parsed
- **THEN** it has gap numbers 1 and 2, number 1 with the texts "mitochondria" and "heat", and number 2 with the text "ATP" and the hint "energy molecule"

#### Scenario: No gaps
- **WHEN** a passage without any gap is parsed
- **THEN** it is refused with an error saying the passage has no gaps

#### Scenario: Nested gap
- **WHEN** the passage "{{c1::outer {{c2::inner}} text}}" is parsed
- **THEN** it is refused with an error saying a gap is inside another gap

#### Scenario: Unclosed gap
- **WHEN** the passage "The {{c1::mitochondria makes ATP" is parsed
- **THEN** it is refused with an error saying a gap is not closed

#### Scenario: Empty gap
- **WHEN** the passage "The {{c1::  }} makes ATP" is parsed
- **THEN** it is refused with an error saying a gap is empty

#### Scenario: Too many numbers
- **WHEN** a passage with 21 different gap numbers is parsed
- **THEN** it is refused with an error saying at most 20 gap numbers are allowed

### Requirement: Cloze card text
For gap number N, the card's question SHALL be the passage with every gap of number N shown as `[…]`, or as `[hint]` when that gap has a hint, and every other gap replaced by its text. The answer SHALL be the text of number N's gaps in passage order, joined by "; ". The filled passage, with every gap replaced by its text, SHALL be available for display.

#### Scenario: Question and answer per number
- **GIVEN** the passage "The {{c1::mitochondria}} makes {{c2::ATP::energy molecule}}"
- **WHEN** the cards' text is derived
- **THEN** number 1 asks "The […] makes ATP" with answer "mitochondria", number 2 asks "The mitochondria makes [energy molecule]" with answer "ATP", and the filled passage is "The mitochondria makes ATP"

#### Scenario: Repeated number
- **GIVEN** the passage "{{c1::Na}} and {{c1::K}} pumps"
- **WHEN** number 1's text is derived
- **THEN** it asks "[…] and […] pumps" with answer "Na; K"

### Requirement: Creating cloze cards
Creating cloze cards from a passage, an optional extra note and optional tags SHALL save one cloze note with fields text and extra, and one free-text card per gap number in the chosen deck, with the number as the card's ordinal, all queued for check generation and given the tags, in one transaction. Each card SHALL keep its own check set. An invalid passage, invalid tags or a missing deck SHALL be refused and save nothing.

#### Scenario: Two queued cards from two gaps
- **GIVEN** a deck
- **WHEN** cloze cards are created from "The {{c1::mitochondria}} makes {{c2::ATP::energy molecule}}"
- **THEN** two queued free-text cards exist in one cloze note: ordinal 1 asks "The […] makes ATP" with answer "mitochondria", ordinal 2 asks "The mitochondria makes [energy molecule]" with answer "ATP", and two generation jobs are queued

#### Scenario: Invalid passage saves nothing
- **WHEN** cloze cards are created from a passage with no gaps, a nested gap or an unclosed gap
- **THEN** a readable error names the problem and no note, card or generation job is saved

### Requirement: Previewing a cloze passage
Previewing a passage SHALL return the cards it would make (ordinal, question and answer) and its filled passage without saving anything. For an existing cloze note it SHALL also report which ordinals saving would add, change, leave unchanged and remove. An invalid passage SHALL be refused with the same readable error as creating cards.

#### Scenario: Removed gap reported before saving
- **GIVEN** a cloze note with gaps 1, 2 and 3
- **WHEN** a passage that changes gap 2, drops gap 3 and adds gap 4 is previewed for that note
- **THEN** the preview reports ordinal 1 unchanged, 2 changed, 3 removed and 4 added, and nothing is saved

#### Scenario: Invalid passage refused in preview
- **WHEN** a passage with an unclosed gap is previewed
- **THEN** a readable error says a gap is not closed

### Requirement: Editing a cloze note
Editing a cloze note SHALL save the new passage and extra. A card whose own gaps (hidden text and hint) are unchanged SHALL keep its checks, status and schedule, its question following the new passage. A card whose gaps changed SHALL take the new text and regenerate its checks, keeping or resetting its schedule as chosen. Gap numbers new since the previous passage SHALL get queued cards; cards of numbers no longer in the passage SHALL be deleted.

#### Scenario: Change, remove and add gaps
- **GIVEN** a cloze note with gaps 1, 2 and 3 whose cards are scheduled and have checks
- **WHEN** it is edited to change gap 2's text, remove gap 3 and add gap 4, keeping schedules
- **THEN** card 1 keeps its answer, checks, status and schedule and is not queued, its question now showing the new gap 2 text, card 2 has the new text, is queued to regenerate and keeps its schedule, card 3 is deleted, and a new queued card 4 exists in the same note

#### Scenario: Passage reworded around an unchanged gap
- **GIVEN** a cloze note "{{c1::Paris}} is the capital of France" whose card has checks and a schedule
- **WHEN** it is edited to "{{c1::Paris}} lies on the Seine"
- **THEN** the card keeps its checks, status and schedule and is not queued, and its question becomes "[…] lies on the Seine"

#### Scenario: No card would remain
- **GIVEN** a cloze note "{{c1::a}} {{c2::b}}" whose card 2 was deleted on its own
- **WHEN** it is edited to "a {{c2::b}}"
- **THEN** card 1 is deleted, a new queued card 2 is made, and the note keeps the new passage

#### Scenario: Only the extra changes
- **GIVEN** a cloze note with three cards
- **WHEN** only its extra is edited
- **THEN** no card changes or is queued

#### Scenario: Invalid edit changes nothing
- **WHEN** a cloze note is edited to a passage with a nested gap
- **THEN** it is refused and the note and its cards are unchanged

### Requirement: Cloze cards are edited through their note
Editing the text of one card of a cloze note directly SHALL be refused with a message to edit the note instead, and SHALL change nothing. Repair and appeal fixes to a cloze card's question or answer SHALL change the note's passage instead, through the same cloze note edit.

#### Scenario: Card text edit refused
- **WHEN** the text of one card of a cloze note is edited directly
- **THEN** it is refused with a message to edit the note instead

#### Scenario: Repair fix changes the passage
- **WHEN** a repair fix to a cloze card's question is applied
- **THEN** the note's passage changes and its cards are re-derived from it, without the refusal

### Requirement: Replacing a passage's hidden texts
The app SHALL be able to replace the texts of all of a passage's hidden spans, in passage order, keeping each gap's number and hint and the text around the gaps. It SHALL refuse when the number of texts differs from the number of hidden spans, a text is blank or would open or close a gap, or the passage is invalid.

#### Scenario: Hidden texts replaced with hints kept
- **WHEN** the hidden texts of "{{c1::Paris::city}} is in {{c2::France}}" are replaced with "Lyon" and "Gaul"
- **THEN** the passage is "{{c1::Lyon::city}} is in {{c2::Gaul}}"

#### Scenario: Wrong number of texts refused
- **WHEN** the hidden texts of "{{c1::a}} and {{c2::b}}" are replaced with one text
- **THEN** it is refused
