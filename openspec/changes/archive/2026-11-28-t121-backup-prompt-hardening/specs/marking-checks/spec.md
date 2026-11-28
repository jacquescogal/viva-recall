## ADDED Requirements

### Requirement: Copy instruction only where images are restored
Only the agent prompts whose output can get image references back (generator, appeal, repair, question rework) SHALL ask the agent to copy an image's "[Image: …]" description exactly. The notes-to-cards and multiple-choice options prompts SHALL carry the image and maths note without that instruction.

#### Scenario: No copy instruction where images are not restored
- **WHEN** the notes-to-cards and multiple-choice options system prompts are built
- **THEN** each says images appear as "[Image: …]" descriptions and maths as LaTeX, neither asks to copy an "[Image: …]" description, and both prompt versions differ from the versions before this change

### Requirement: Self-marked image answer regains text
When the answer of a card that still carries the reason "This answer is an image, so you mark it yourself" is edited to hold text again, the system SHALL turn manual marking off and queue the card for check generation. A card the learner chose to mark manually SHALL keep manual marking when edited.

#### Scenario: Image-only answer regains text
- **GIVEN** a card self-marked with the reason "This answer is an image, so you mark it yourself"
- **WHEN** its answer is edited to "The mitral valve" followed by the image
- **THEN** manual marking is off, and the card is queued and its checks are generated

#### Scenario: Learner's own manual marking is kept
- **GIVEN** a card the learner set to manual marking, without the image-only reason
- **WHEN** its answer is edited
- **THEN** manual marking stays on
