## MODIFIED Requirements

### Requirement: Card page Tags field
The card page SHALL show a Tags field holding the card's tags separated by spaces. Pressing Enter in it, or leaving it after a change, SHALL save the typed tags under the tag rules on that card only, then show the saved tags and announce that they were saved. Text that breaks a tag rule SHALL show the problem by the field and save nothing. The field SHALL work from the keyboard alone.

#### Scenario: Tags saved with Enter
- **GIVEN** a standalone card's page
- **WHEN** the user types "bio ch-4" in Tags and presses Enter
- **THEN** the card has the tags `bio` and `ch-4`, the field shows "bio ch-4" and "Tags saved" is announced

#### Scenario: A card in a note keeps its tags to itself
- **GIVEN** a standalone card and another card asking its answer with its question as the answer, the other card untagged
- **WHEN** the user types "bio" in Tags on the first card's page and presses Enter
- **THEN** that card is tagged `bio` and the other card is unchanged

#### Scenario: Saved on leaving the field
- **GIVEN** a standalone card's page
- **WHEN** the user types "formula" in Tags and Tabs away
- **THEN** the card is tagged `formula`

#### Scenario: A broken rule saves nothing
- **WHEN** the user enters a tag longer than the tag limit and presses Enter
- **THEN** the field shows the problem and the card's tags are unchanged
