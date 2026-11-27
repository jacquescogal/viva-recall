## ADDED Requirements

### Requirement: Write cloze cards
The Write cards card type bar SHALL offer Free text, Multiple choice and Cloze. Cloze mode SHALL show a Passage field and an optional Extra field. A hint beside Submit SHALL say "Makes N card" or "Makes N cards" for a valid passage, or name every problem with it (and "Choose a deck" when no deck is chosen). Submit SHALL save one cloze note with one card per gap number, clear Passage and Extra, and put focus in Passage. An invalid passage SHALL save nothing.

#### Scenario: One gap makes one card
- **GIVEN** Cloze mode with the passage "The powerhouse of the cell is the {{c1::mitochondria}}"
- **THEN** the hint says "Makes 1 card" and Submit is enabled

#### Scenario: Submit a cloze passage
- **WHEN** the user submits a valid cloze passage
- **THEN** one card per gap number is saved in the chosen deck, Passage and Extra are cleared and Passage has focus

#### Scenario: A passage with no gaps
- **GIVEN** Cloze mode with a passage that has no gaps
- **WHEN** the user tries to submit it
- **THEN** nothing is saved and the hint says the passage has no gaps

#### Scenario: Several gap numbers
- **GIVEN** a passage using gaps c1, c2 and c2 again
- **THEN** the hint says "Makes 2 cards"

### Requirement: Also make the reverse card
In Free text mode, Write cards SHALL show an "Also make the reverse card" checkbox, unchecked at first. When it is checked, Submit SHALL save a reverse note with two linked cards: one asking the question, one asking the answer. The checkbox SHALL keep its state for the next card and across switching card type.

#### Scenario: Both ways
- **GIVEN** Free text with "Also make the reverse card" checked
- **WHEN** the user submits a question and an answer
- **THEN** two linked cards are created, the Question and Answer are cleared, and the checkbox is still checked

#### Scenario: One way
- **GIVEN** Free text with the checkbox unchecked
- **WHEN** the user submits a question and an answer
- **THEN** one standalone card is created

### Requirement: Write cards tags
Write cards SHALL have a Tags field taking space-separated tags. Every card Submit creates (free text, both ways, multiple choice or cloze) SHALL get those tags, saved together with the card. The field SHALL stay filled after Submit and across switching card type until the user changes it. A tag list breaking the tag rules SHALL show its problem under the field and disable Submit.

#### Scenario: Tags stay for the next cards
- **GIVEN** Tags "bio ch-4"
- **WHEN** three cards are written in a row
- **THEN** all three cards have both tags and the Tags field still shows "bio ch-4"

#### Scenario: Tags on both cards of a both-ways card
- **GIVEN** Tags "bio" and "Also make the reverse card" checked
- **WHEN** the card is submitted
- **THEN** both linked cards have the tag bio

#### Scenario: Tags on cloze cards
- **GIVEN** Tags "bio" and a cloze passage with two gap numbers
- **WHEN** the passage is submitted
- **THEN** both cards have the tag bio

#### Scenario: An invalid tag
- **GIVEN** Tags with a tag longer than 40 characters
- **THEN** the field shows the problem, Submit is disabled and nothing is saved
