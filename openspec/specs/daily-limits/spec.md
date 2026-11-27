# daily-limits Specification

## Purpose

Caps how many new cards and reviews each deck puts into a day's study queue, so a large import or a backlog doesn't arrive all at once. Every deck has its own daily allowance (the Settings values are the default), a parent deck's allowance also covers its subdecks, and study ahead and exams are never limited.

## Requirements

### Requirement: Daily limit settings
The system SHALL keep a default daily limit for new cards (30) and for reviews (300), each a whole number from 0 to 9999, in the app settings. Every deck SHALL have its own new-card and review limit: its override when one is set, otherwise the default. Setting a deck's override to empty SHALL clear it so the deck follows the default again. A value outside 0–9999 SHALL be refused.

#### Scenario: Defaults
- **WHEN** the settings have never been saved
- **THEN** the daily limits are 30 new cards and 300 reviews per deck

#### Scenario: Deck override
- **WHEN** the default is 30 new cards and "Bio" has a new-card override of 5
- **THEN** Bio's new-card limit is 5 and every deck without an override has 30

#### Scenario: Clearing an override
- **WHEN** Bio's new-card override of 5 is cleared
- **THEN** Bio's new-card limit is the default again

#### Scenario: Out of range
- **WHEN** a deck override of -1 or 10000 is set
- **THEN** it is refused and the deck keeps its previous limits

### Requirement: Card kinds for daily limits
For daily limits a card SHALL be new when it has never been reviewed or all its reviews have been undone or retired by a schedule reset, a review card when it is in the review state, and learning otherwise (being learned or relearned). Learning cards SHALL never be limited and SHALL not use any allowance.

#### Scenario: Undone first review
- **WHEN** a new card's only review is undone
- **THEN** the card is new again and is limited by the new-card limit

#### Scenario: Learning cards always queued
- **WHEN** every deck's limits are used up and a card is being relearned and is due
- **THEN** that card is still queued

### Requirement: Reviews done today
The allowance used today SHALL be the reviews made since the start of the user's local day that are still live: not replaced by another rating and not undone. A review SHALL count as new when the card was new before it, as a review when the card was in the review state before it, and not at all otherwise. Each counted review SHALL count against the card's deck and every ancestor deck.

#### Scenario: Earlier reviews today
- **WHEN** 20 new cards in a deck were reviewed today and the deck's new-card limit is 30
- **THEN** the next study queue admits at most 10 new cards from it

#### Scenario: Undone or retired review
- **WHEN** 20 new cards were reviewed today and one of those reviews is undone or retired by a schedule reset
- **THEN** the next study queue admits 11 new cards

#### Scenario: Corrected rating counted once
- **WHEN** a review of a new card today is replaced by a corrected rating
- **THEN** it still counts as one new card done today

#### Scenario: Yesterday does not count
- **WHEN** 30 new cards were reviewed yesterday in local time and none today
- **THEN** today's full new-card allowance is available

#### Scenario: Subdeck reviews count for the parent
- **WHEN** 3 new cards in "Cell", a subdeck of "Bio", were reviewed today
- **THEN** 3 new cards are counted against both Cell and Bio

### Requirement: Limited study queue
A study queue SHALL take due cards in due order and SHALL admit a new or review card only while its deck, and each ancestor deck up to the highest selected deck above it, has allowance left for that kind today; admitting it SHALL use one from each. With no deck selected, every ancestor SHALL apply, so each top-level deck has its own allowance. Each selected deck SHALL get its own allowance.

#### Scenario: Import flood
- **WHEN** 500 new cards are due now in one deck, nothing was reviewed today and the limits are the defaults
- **THEN** 30 new cards are queued and 470 are held back

#### Scenario: Parent limit caps its subdecks
- **WHEN** "Bio" has a new-card limit of 5, its subdeck "Cell" has the default of 30, both hold due new cards, and all decks are studied
- **THEN** at most 5 new cards from Bio and Cell together are queued

#### Scenario: Subdeck limit inside its parent
- **WHEN** "Bio" has the default of 30 and its subdeck "Cell" has a new-card limit of 2, and Bio is studied
- **THEN** at most 2 of the queued new cards are from Cell, and Bio's other new cards fill the rest of its 30

#### Scenario: Each selected deck has its own allowance
- **WHEN** "Bio" and "Chem" are top-level decks with the default limits and 100 due new cards each, and both are selected
- **THEN** up to 60 new cards are queued, 30 from each

#### Scenario: Studying a subdeck alone
- **WHEN** "Bio" has a new-card limit of 5, its subdeck "Cell" has the default of 30, and only Cell is selected
- **THEN** up to 30 new cards from Cell are queued

#### Scenario: Reviews limited separately
- **WHEN** a deck has 400 due review cards and 50 due new cards with the default limits
- **THEN** 300 review cards and 30 new cards are queued

### Requirement: Unlimited queues
Study-ahead queues, queues asked for with limits ignored, and exams SHALL not be limited by the daily limits; they SHALL include every card they would include without limits. Their reviews SHALL still count as done today.

#### Scenario: Study ahead past the limit
- **WHEN** today's limits are used up and the user studies ahead to tomorrow
- **THEN** every card due by the end of tomorrow is queued

#### Scenario: Ignoring limits
- **WHEN** today's limits are used up and a study queue is asked for with limits ignored
- **THEN** every due card is queued

#### Scenario: Exams not limited
- **WHEN** today's limits are used up and the user starts an exam
- **THEN** the exam draws its questions from all ready cards in the chosen decks as before

### Requirement: Held-back counts
The study statistics SHALL report, for the selected decks, how many cards today's limited queue would hold and how many due new cards and due review cards the limits hold back. The forecast SHALL report today's held-back new and review cards for the same decks. Learning cards SHALL never be counted as held back.

#### Scenario: Counts after an import
- **WHEN** 500 new cards are due now, nothing was reviewed today and the limits are the defaults
- **THEN** the statistics report 30 cards to study and 470 new cards held back, and the forecast reports 470 new cards held back today

#### Scenario: Nothing held back
- **WHEN** fewer cards are due than the limits allow
- **THEN** the cards to study equal the due cards and nothing is held back

### Requirement: Daily limit defaults in Settings
Settings SHALL have a Daily limits panel with "New cards per day" and "Reviews per day" fields showing the saved default limits, saved with Save settings and announced like any settings save. A field that is not a whole number from 0 to 9999 SHALL block the save with an error naming the allowed range. The panel SHALL say that the values apply to every deck without its own limits.

#### Scenario: Changing the new-card default
- **WHEN** New cards per day is set to 20 in Settings and the settings are saved
- **THEN** the saved settings hold 20 new cards per day and "Settings saved." is announced

#### Scenario: Fields show the defaults
- **WHEN** Settings is opened and the limits have never been changed
- **THEN** New cards per day shows 30 and Reviews per day shows 300

#### Scenario: Invalid value refused
- **WHEN** Reviews per day is set to 10000 or left empty and the settings are saved
- **THEN** nothing is saved and the error says the limit must be a whole number from 0 to 9999

### Requirement: Parent and subdeck limits explained
The Daily limits panel and a deck's Study options form SHALL explain in plain words that studying a deck counts its subdecks' cards against that deck's limits as well as their own, and that studying a subdeck on its own uses only the subdeck's limits, not its parent's.

#### Scenario: Explanation in Settings
- **WHEN** the Daily limits panel is shown
- **THEN** it says that a subdeck studied on its own uses its own limits, not its parent's

#### Scenario: Explanation in Study options
- **WHEN** a deck's Study options form is open
- **THEN** it says that a subdeck studied on its own uses its own limits, not its parent's
