## ADDED Requirements

### Requirement: Suspension badges on card rows
Each Library card row SHALL show, beside its status, a "suspended" badge for a card suspended by the learner, "suspended (leech)" for one suspended as a leech, and "buried" for a card whose burial has not yet ended. A burial that has ended SHALL show no badge.

#### Scenario: Suspended row
- **WHEN** the Library lists a ready card suspended by the learner
- **THEN** its row shows "ready" and a "suspended" badge

#### Scenario: Expired burial
- **WHEN** the Library lists a card whose burial ended yesterday
- **THEN** its row shows no "buried" badge

### Requirement: Suspended filter
The Library toolbar SHALL have a "Suspended only" filter beside "Needs attention only". Turned on, it SHALL limit the card sections to suspended cards (for any reason), their counts reading "N of M" like a search. Like the other filters it SHALL clear the selection when changed, be kept while the app is open (so it survives opening a card and going back) and reset on restart. Clearing the search SHALL also turn it off.

#### Scenario: Only suspended cards
- **GIVEN** a deck with 3 cards, one of them suspended
- **WHEN** the learner turns on "Suspended only"
- **THEN** only the suspended card is listed and the section reads "In this deck · 1 of 3"

#### Scenario: Kept across a card page
- **WHEN** "Suspended only" is on and the learner opens a listed card and goes back
- **THEN** "Suspended only" is still on and only suspended cards are listed

#### Scenario: Clear search turns it off
- **WHEN** "Suspended only" is on, no card matches, and the learner activates "Clear search"
- **THEN** "Suspended only" is off and the deck's cards are listed
