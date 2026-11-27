## ADDED Requirements

### Requirement: Tag chips on card rows
A Library card row SHALL show the card's tags, in their sorted order, as small text chips under its question. The chips SHALL be plain text, not separate Tab stops, so keyboard navigation through the rows is unchanged. A card without tags SHALL show no chips.

#### Scenario: Tagged card row
- **GIVEN** a card tagged `formula` and `Ch-4`
- **WHEN** the Library lists it
- **THEN** its row shows the chips `Ch-4` and `formula` under the question

#### Scenario: Chips are not Tab stops
- **WHEN** the learner Tabs from a tagged row's checkbox
- **THEN** focus moves to the row's question, then on to the next row, never onto a chip

### Requirement: Tag filter
The Library toolbar SHALL have a "Tag" filter: a select offering "Any tag" and every tag in use with its card count. Choosing a tag SHALL list only cards carrying it, matched case-insensitively, combined with the current deck (and its subdecks) and the other filters, counts reading "N of M" like a search. Like the other filters it SHALL clear the selection when changed, be kept while the app is open, reset on restart, and be turned off by "Clear search".

#### Scenario: Tag across decks
- **GIVEN** cards tagged `formula` in two decks and other cards untagged
- **WHEN** the learner chooses `formula` in the Tag filter with All decks current
- **THEN** exactly the cards tagged `formula` are listed

#### Scenario: Tag and deck combined
- **GIVEN** cards tagged `formula` in "Physics" and in "Chemistry"
- **WHEN** the Tag filter is `formula` and "Physics" is the current deck
- **THEN** only the `formula` cards in "Physics" and its subdecks are listed

#### Scenario: Matched case-insensitively
- **GIVEN** a card tagged `Formula`
- **WHEN** the Tag filter is `formula`
- **THEN** the card is listed

#### Scenario: Kept across opening a card
- **WHEN** the Tag filter is set, the learner opens a listed card and goes back
- **THEN** the Tag filter is still set and only cards with that tag are listed

#### Scenario: Cleared with the filters
- **WHEN** the Tag filter is set, no card matches the search, and the learner activates "Clear search"
- **THEN** the Tag filter is back to "Any tag"

### Requirement: Bulk add and remove tags
With cards selected, the Library SHALL offer "Add tag" and "Remove tag". Each SHALL open an inline panel with a tag field that takes focus; Enter SHALL apply the typed tags to every selected card, and Esc SHALL close the panel with focus back on its trigger. On success the panel SHALL close, focus SHALL return to the trigger, the flash SHALL say what changed, and the tag filter's list SHALL update. Invalid tag text SHALL be reported in the panel.

#### Scenario: Add a tag from the keyboard
- **GIVEN** three selected cards
- **WHEN** the learner opens "Add tag" with the keyboard, types `exam-2` and presses Enter
- **THEN** all three cards are tagged `exam-2`, the flash says "Added “exam-2” to 3 cards" and focus is back on "Add tag"

#### Scenario: Remove a tag
- **GIVEN** selected cards tagged `old`
- **WHEN** the learner removes `old` with "Remove tag"
- **THEN** the cards no longer carry `old`, the flash says so and the Tag filter's list no longer counts them for `old`

#### Scenario: Esc closes the panel
- **WHEN** the "Add tag" panel is open and the learner presses Esc
- **THEN** the panel closes and focus is on "Add tag"

#### Scenario: Invalid tag text
- **WHEN** the learner types a tag longer than 40 characters and presses Enter
- **THEN** the panel stays open with an error saying tags can be at most 40 characters, and no card changes

#### Scenario: Nothing selected
- **WHEN** no card is selected
- **THEN** "Add tag" and "Remove tag" are disabled
