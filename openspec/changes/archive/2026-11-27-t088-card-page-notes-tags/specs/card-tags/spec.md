## ADDED Requirements

### Requirement: Tags on the card page
The card page SHALL show a Tags field holding the card's tags separated by spaces. Pressing Enter in it, or leaving it after a change, SHALL save the typed tags under the tag rules on the card and on every other card of its note, then show the saved tags and announce that they were saved. Text that breaks a tag rule SHALL show the problem by the field and save nothing. The field SHALL work from the keyboard alone.

#### Scenario: Tags on a reverse card reach its sibling
- **GIVEN** a card in a reverse note
- **WHEN** the user types "bio ch-4" in Tags and presses Enter
- **THEN** both cards in the note have the tags `bio` and `ch-4`, and the field shows "bio ch-4"

#### Scenario: Saved on leaving the field
- **GIVEN** a standalone card's page
- **WHEN** the user types "formula" in Tags and Tabs away
- **THEN** the card is tagged `formula`

#### Scenario: A broken rule saves nothing
- **WHEN** the user enters a tag longer than the tag limit and presses Enter
- **THEN** the field shows the problem and the card's tags are unchanged
