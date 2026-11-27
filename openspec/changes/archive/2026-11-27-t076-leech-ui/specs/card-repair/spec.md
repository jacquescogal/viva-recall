## ADDED Requirements

### Requirement: Fix with assistant for leech cards
A free-text leech card's page SHALL offer "Fix with assistant" in its leech notice, opening the same repair chat and pane as for a flagged card, with the same focus behaviour (it stays enabled while the chat is open and then moves focus into the chat). The card page opened from Study's leech notice SHALL open with that chat already open. The repair context SHALL include the card's lapses, so the assistant can explain why a card that is not flagged keeps being forgotten.

#### Scenario: Open from the leech notice
- **WHEN** the learner activates "Fix with assistant" in a leech card's notice
- **THEN** the repair pane opens for that card, as from a flagged card's button

#### Scenario: Opened from Study
- **WHEN** the card page opens from Study's leech notice
- **THEN** the repair pane is open and focus moves to its reply box when it appears

#### Scenario: Lapses in the context
- **GIVEN** a ready card with 9 lapses
- **WHEN** its repair context is built
- **THEN** it says the card has lapsed 9 times and is not flagged

## MODIFIED Requirements

### Requirement: Repair context
The assistant SHALL receive:
- the card's question and answer, its status and reason
- the card's lapses (times it was forgotten after being learned), when it has any, saying that a ready card is not flagged
- the active check set, including quality and accuracy warnings
- the latest markability run: each test answer, its expected and actual verdict, and every check's probability
- the user's own regression-bank entries
- for failed cards, the generation error

#### Scenario: Diagnosis names the failing answer in plain words
- **WHEN** a card is flagged because a test answer left the marker unsure on mc1
- **THEN** the assistant's first message describes that test answer and what mc1 checks in plain language, not only the check id

#### Scenario: A card that never lapsed
- **WHEN** the repair context of a card with 0 lapses is built
- **THEN** it has no lapses line
