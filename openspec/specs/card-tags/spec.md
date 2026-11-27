# card-tags Specification

## Purpose

Lets the learner label cards with flat, case-insensitive tags that cut across decks, edit them on one or many cards at once, and see every tag in use with how many cards carry it.

## Requirements

### Requirement: Tag rules
The system SHALL treat a tag as one word of text: it SHALL contain no whitespace and be at most 40 characters long, and a card SHALL carry at most 20 tags. Tags SHALL be flat: `::` or other separators are literal text. Tags SHALL compare case-insensitively (ASCII letters); a card SHALL hold each tag once, keeping the first spelling given. Blank entries SHALL be ignored. A tag list that breaks a rule SHALL be refused with a readable error naming the problem.

#### Scenario: Duplicates in another case are dropped
- **WHEN** the tags `Ch-4 formula ch-4` are given for a card
- **THEN** the card's tags are `Ch-4` and `formula`

#### Scenario: Tag text is split on whitespace
- **WHEN** the tag text `  bio::cells   formula ` is parsed
- **THEN** the tags are `bio::cells` and `formula`

#### Scenario: Tag too long
- **WHEN** a tag of 41 characters is given
- **THEN** it is refused with an error saying tags can be at most 40 characters, and nothing changes

#### Scenario: Tag containing whitespace
- **WHEN** the single tag `chapter 4` is sent as one entry
- **THEN** it is refused with an error saying tags can't contain spaces, and nothing changes

#### Scenario: Too many tags
- **WHEN** 21 different tags are given for a card
- **THEN** it is refused with an error saying a card can have at most 20 tags, and nothing changes

### Requirement: Cards carry their tags
Every card the system returns SHALL include its tags, sorted case-insensitively. A card without tags SHALL have an empty tag list.

#### Scenario: Tags shown sorted
- **GIVEN** a card tagged `formula` and `Ch-4`
- **WHEN** the card is read, alone or in a card list
- **THEN** its tags are `Ch-4`, `formula`

#### Scenario: Untagged card
- **WHEN** a card with no tags is read
- **THEN** its tags are an empty list

### Requirement: Setting tags on cards
The system SHALL let the learner replace the tags of one or more cards with a given tag list. The change SHALL be all-or-nothing: if any card id names no card, or the tags break a rule, the system SHALL refuse with a readable error and change no card's tags.

#### Scenario: Replace a card's tags
- **GIVEN** a card tagged `old`
- **WHEN** its tags are set to `Ch-4 formula ch-4`
- **THEN** its tags are `Ch-4`, `formula`, and `old` is gone

#### Scenario: Clear tags
- **GIVEN** a tagged card
- **WHEN** its tags are set to an empty list
- **THEN** it has no tags

#### Scenario: Missing card refuses the whole request
- **GIVEN** two cards, one of which has since been deleted
- **WHEN** tags are set for both
- **THEN** the request is refused and the remaining card's tags are unchanged

### Requirement: Adding and removing tags on cards
The system SHALL let the learner add tags to, or remove tags from, one or more cards, leaving their other tags as they are. Adding a tag a card already has, in any case, SHALL keep the card's spelling. Removing SHALL match tags case-insensitively. Either change SHALL be all-or-nothing: a missing card, a broken rule or a card that would exceed 20 tags SHALL refuse it with a readable error, changing no card.

#### Scenario: Add to several cards
- **GIVEN** a card tagged `Formula` and an untagged card
- **WHEN** `formula` and `ch-4` are added to both
- **THEN** the first card's tags are `ch-4`, `Formula` and the second card's are `ch-4`, `formula`

#### Scenario: Add with a missing card
- **GIVEN** two cards where one id no longer names a card
- **WHEN** tags are added to both
- **THEN** the request is refused and neither card's tags change

#### Scenario: Add beyond the limit
- **GIVEN** a card with 19 tags
- **WHEN** two new tags are added to it
- **THEN** the request is refused with an error saying a card can have at most 20 tags, and the card keeps its 19 tags

#### Scenario: Remove case-insensitively
- **GIVEN** a card tagged `Ch-4` and `formula`
- **WHEN** `CH-4` is removed from it
- **THEN** its tags are `formula`

### Requirement: Listing tags in use
The system SHALL list every tag carried by at least one card, once per tag compared case-insensitively, with the number of cards carrying it, across all decks. Where cards spell a tag differently, the listing SHALL show the spelling most cards use. The list SHALL be sorted case-insensitively.

#### Scenario: Counts each tag once per card
- **GIVEN** a card whose tags were set to `Ch-4 formula ch-4`
- **WHEN** tags are listed
- **THEN** `Ch-4` and `formula` each appear with count 1

#### Scenario: Same tag in two decks
- **GIVEN** a card tagged `formula` in one deck and a card tagged `Formula` in another
- **WHEN** tags are listed
- **THEN** the tag appears once, with count 2

### Requirement: Tags follow card copies and deletions
Duplicating a card SHALL give the copy the same tags. Deleting a card SHALL remove its tags, so the tag listing no longer counts it and a tag no card carries is no longer listed.

#### Scenario: Duplicate keeps tags
- **GIVEN** a card tagged `formula`
- **WHEN** it is duplicated
- **THEN** the copy is tagged `formula` and the tag listing counts `formula` twice

#### Scenario: Delete removes tags
- **GIVEN** the only card tagged `formula`
- **WHEN** it is deleted
- **THEN** `formula` no longer appears in the tag listing

### Requirement: Tag edits refresh card views
After tags are set, added or removed, the system SHALL tell open card views that cards changed, so lists and tag listings reload. An add or remove that changes no card's tags SHALL leave every card's last-updated time as it was and send no notice; cards whose tags do change SHALL have their last-updated time updated.

#### Scenario: Views told after a tag change
- **WHEN** tags are added to a card
- **THEN** a cards-changed notice is sent

#### Scenario: Nothing to change
- **GIVEN** a card already tagged `formula`
- **WHEN** `Formula` is added to it, or `absent` is removed from it
- **THEN** no cards-changed notice is sent and its last-updated time is unchanged

#### Scenario: Only changed cards touched
- **GIVEN** a card tagged `old` and an untagged card
- **WHEN** `old` is removed from both
- **THEN** only the first card's last-updated time changes

### Requirement: Tags on imported cards
When an import maps a tags column, each imported card SHALL get the tags in its row's tags cell, split on whitespace and cleaned by the tag rules. A tag that breaks a rule SHALL be dropped from that row, and tags beyond the per-card limit SHALL be dropped, keeping the first ones; the row itself SHALL still be imported. This SHALL hold in either import mode.

#### Scenario: Row tags kept
- **WHEN** a row's tags cell is `bio  Ch-4 ch-4` and the file is imported
- **THEN** the card's tags are `bio` and `Ch-4`

#### Scenario: Too-long tag dropped, row kept
- **WHEN** a row's tags cell holds `bio` and a 41-character tag
- **THEN** the card is imported tagged `bio` only

#### Scenario: More than 20 tags in a row
- **WHEN** a row's tags cell holds 22 different tags
- **THEN** the card is imported with the first 20 and the other 2 are counted as dropped

#### Scenario: Blank tags cell
- **WHEN** a row's tags cell is blank
- **THEN** the card is imported with no tags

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

### Requirement: Card page tag saves across a note
When a related card of the note has other tags than this card, the Tags field SHALL say that saving gives every card in the note this card's tags. Tags saved while an earlier save is still in progress SHALL be saved after it, and the field SHALL keep showing them.

#### Scenario: Related cards with other tags
- **GIVEN** a reverse card with no tags whose reverse card is tagged `other`
- **WHEN** its page is shown
- **THEN** the Tags field says saving gives every card in the note this card's tags

#### Scenario: A second save during the first
- **GIVEN** a card page where saving the tag `bio` is still in progress
- **WHEN** the user changes the tags to "bio ch-4" and presses Enter
- **THEN** once the first save finishes the card is tagged `bio` and `ch-4` and the field shows "bio ch-4"

### Requirement: Tag fields read tag text alike
Write cards' Tags field, the card page's Tags field and the Library's bulk Add tag and Remove tag panels SHALL read typed tag text the same way under the tag rules, so text breaking a rule gets the same message in each. The bulk Add tag panel SHALL apply the per-card tag limit; the bulk Remove tag panel SHALL accept any number of tags. A bulk panel with no tag typed SHALL ask for one.

#### Scenario: Same message in the bulk panel as in Write cards
- **GIVEN** the text "ok" followed by a tag longer than 40 characters
- **WHEN** it is applied in the Library's bulk Add tag panel
- **THEN** the panel shows the same message Write cards shows for that text, and no card changes

#### Scenario: Remove takes any number of tags
- **GIVEN** selected cards and 21 tags typed in the bulk Remove tag panel
- **WHEN** the learner presses Enter
- **THEN** the 21 tags are removed from the selected cards with no tag-count error

#### Scenario: Nothing typed
- **WHEN** the learner presses Enter in a bulk tag panel with no tag typed
- **THEN** the panel asks for a tag and no card changes
