## ADDED Requirements

### Requirement: Question rework pane follows its draft
The question rework pane SHALL close, discarding its chat, when the question it was opened for changes other than by choosing a rewording: when the user edits the question, when Write cards switches card type, and in card detail when the card reloads. Switching the card type back SHALL NOT start a new chat turn.

#### Scenario: Switching card type and back
- **WHEN** the rework chat is open on Write cards and the user switches to Free text and back to Multiple choice
- **THEN** the pane is closed and no new chat turn starts

#### Scenario: Editing the question closes the pane
- **WHEN** the rework pane is open and the user edits the question
- **THEN** the pane closes

#### Scenario: Card reload closes the pane
- **WHEN** the rework pane is open in a multiple-choice card's detail and the card reloads
- **THEN** the pane closes, so a later choice cannot land on a replaced draft
