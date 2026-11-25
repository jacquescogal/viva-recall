## ADDED Requirements

### Requirement: Question rework chat for multiple-choice drafts
The app SHALL offer a question rework chat for a multiple-choice draft whose question the generator declined as too unclear. It SHALL work on the draft's unsaved text, needing no saved card, use the appeal agent's model and key, and open in the repair chat's pane, layout and text formatting. The assistant SHALL receive the draft's question, its answer and wrong options if written, and the generator's reason, and its first message SHALL arrive without the user typing anything.

#### Scenario: Context includes the generator's reason
- **WHEN** the question rework chat opens for "When did it end?" with the reason "It is not clear which war the question means"
- **THEN** the assistant's instructions include that question, the draft's filled options, and that reason, and its first reply is returned without a user message

#### Scenario: Follow-up message
- **WHEN** the user replies "it's about the Cold War" in the chat
- **THEN** the assistant answers with the whole conversation so far and can offer new reworded questions

### Requirement: Question rework options
Messages in the question rework chat that propose fixes SHALL end with 1–4 options, each with a short label, an explanation and a reworded question (`rewrite_question`). The chat SHALL NOT offer other actions or answer changes. Invalid options SHALL be hidden and the assistant asked to correct them (at most twice). Nothing SHALL change until the user chooses an option; choosing one SHALL hand the reworded question back to the draft and close the chat, without saving any card.

#### Scenario: Only reworded questions are offered
- **WHEN** the assistant's reply offers a `rewrite_question` option and a `manual_marking` option
- **THEN** only the reworded question is shown as an option, and the assistant is asked to correct its options

#### Scenario: Choosing a rewording saves nothing
- **WHEN** the user chooses a reworded question
- **THEN** no card is created or changed and the reworded question is returned to the draft

### Requirement: Question rework chat is not stored
The question rework chat SHALL NOT be stored: closing it discards its transcript, as closing the editor discards the draft.

#### Scenario: Closing discards the chat
- **WHEN** the user closes the question rework chat and opens it again from a new unclear-question error
- **THEN** a fresh chat starts
