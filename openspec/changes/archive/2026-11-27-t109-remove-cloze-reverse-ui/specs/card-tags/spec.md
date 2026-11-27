## ADDED Requirements

### Requirement: Card page Tags field
The card page SHALL show a Tags field holding the card's tags separated by spaces. Pressing Enter in it, or leaving it after a change, SHALL save the typed tags under the tag rules on that card only, then show the saved tags and announce that they were saved. Text that breaks a tag rule SHALL show the problem by the field and save nothing. The field SHALL work from the keyboard alone.

#### Scenario: Tags saved with Enter
- **GIVEN** a standalone card's page
- **WHEN** the user types "bio ch-4" in Tags and presses Enter
- **THEN** the card has the tags `bio` and `ch-4`, the field shows "bio ch-4" and "Tags saved" is announced

#### Scenario: A card in a note keeps its tags to itself
- **GIVEN** a card of a reverse note whose other card has no tags
- **WHEN** the user types "bio" in Tags on its page and presses Enter
- **THEN** that card is tagged `bio` and the other card of the note is unchanged

#### Scenario: Saved on leaving the field
- **GIVEN** a standalone card's page
- **WHEN** the user types "formula" in Tags and Tabs away
- **THEN** the card is tagged `formula`

#### Scenario: A broken rule saves nothing
- **WHEN** the user enters a tag longer than the tag limit and presses Enter
- **THEN** the field shows the problem and the card's tags are unchanged

### Requirement: Card page tag saves in order
Tags saved on the card page while an earlier save is still in progress SHALL be saved after it, and the field SHALL keep showing them.

#### Scenario: A second save during the first
- **GIVEN** a card page where saving the tag `bio` is still in progress
- **WHEN** the user changes the tags to "bio ch-4" and presses Enter
- **THEN** once the first save finishes the card is tagged `bio` and `ch-4` and the field shows "bio ch-4"

## REMOVED Requirements

### Requirement: Tags on the card page
**Reason**: Replaced by "Card page Tags field": tags typed on the card page no longer reach a note's other cards, since reverse and cloze cards are no longer supported (R-040).
**Migration**: None; tag each card on its own page or with the Library's bulk Add tag.

### Requirement: Card page tag saves across a note
**Reason**: Replaced by "Card page tag saves in order"; the card page no longer reads a card's note, so it says nothing about related cards' tags.
**Migration**: None.
