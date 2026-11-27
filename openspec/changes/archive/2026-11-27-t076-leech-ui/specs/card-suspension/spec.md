## ADDED Requirements

### Requirement: Leeches panel in Settings
Settings SHALL have a "Leeches" panel with a "Leech threshold" number field (lapses, a whole number from 2 to 99) and a "Suspend leeches automatically" checkbox, showing the saved values and saved with Save settings. It SHALL say that a new threshold applies from now on and never suspends cards in bulk. While the field holds anything else, it SHALL show why, and Save settings SHALL refuse with that error and save nothing.

#### Scenario: Defaults shown
- **WHEN** Settings opens on a fresh install
- **THEN** the Leeches panel shows threshold 8 and "Suspend leeches automatically" unchecked, with the explanation that a new threshold applies from now on and never suspends cards in bulk

#### Scenario: Threshold saved and applied
- **GIVEN** a ready card with 6 lapses and the threshold 8
- **WHEN** the learner sets the threshold to 5 and activates Save settings
- **THEN** the saved settings hold threshold 5 and the card shows the Leech badge in the Library

#### Scenario: Out of range
- **WHEN** the learner types 1 in the threshold field and activates Save settings
- **THEN** the field says to enter a whole number from 2 to 99, Save settings reports that error and nothing is saved

#### Scenario: From the keyboard
- **WHEN** the learner Tabs through Settings
- **THEN** the threshold field and the checkbox are each reached once, after the daily limit fields, and Space toggles the checkbox

### Requirement: Leech badge and filter in the Library
A Library row SHALL show a "Leech" badge for a leech card (by the saved threshold). The toolbar SHALL have a "Leeches only" filter beside "Suspended only" that limits the card sections to leech cards, their counts reading "N of M" like a search. Like the other filters it SHALL clear the selection when changed, be kept while the app is open, reset on restart, and be turned off by "Clear search".

#### Scenario: Only leeches
- **GIVEN** a deck with 3 ready cards, one with lapses at the threshold
- **WHEN** the learner turns on "Leeches only"
- **THEN** only that card is listed, with a "Leech" badge, and the section reads "In this deck · 1 of 3"

#### Scenario: A card below the threshold
- **WHEN** a ready card's lapses are below the threshold
- **THEN** its row shows no "Leech" badge

#### Scenario: Clear search turns it off
- **WHEN** "Leeches only" is on, no card matches, and the learner activates "Clear search"
- **THEN** "Leeches only" is off and the deck's cards are listed

### Requirement: Leech notice on the card page
The card page of a leech card SHALL show a notice "This card has lapsed N times — it may be badly worded", adding "Suspended as a leech" when it is suspended for that reason. For a free-text card the notice SHALL offer "Fix with assistant", which opens the repair pane as the flagged-card action does. For a multiple-choice card it SHALL offer "Edit options", selecting the Options tab. No notice SHALL show while a fix is processed.

#### Scenario: Leech card page
- **GIVEN** threshold 8 and a ready free-text card with 9 lapses
- **WHEN** its card page is shown
- **THEN** it reads "This card has lapsed 9 times — it may be badly worded" with a "Fix with assistant" button

#### Scenario: Suspended as a leech
- **WHEN** the card page of a leech card suspended as a leech is shown
- **THEN** the notice also says "Suspended as a leech"

#### Scenario: Not a leech
- **WHEN** the card page of a ready card below the threshold is shown
- **THEN** no leech notice shows

### Requirement: Leech notice in Study
When a rating in a session makes the card a leech (a marked answer, a manual or self rating, or an appeal that settles or changes it), the result SHALL show a leech notice with the card's lapses, "Suspended automatically" when it was, and a "Fix with assistant" button ("Edit card" for multiple choice) in the result's action row, reached with ← / → or Tab. Activating it SHALL end the session at that card and open the card page with the repair pane; Back SHALL show the session summary.

#### Scenario: Crossing shown in the result
- **GIVEN** threshold 3 and a due review card with 2 lapses
- **WHEN** the learner rates it Again in a session
- **THEN** the result reads "This card has now lapsed 3 times — it may be badly worded" and offers "Fix with assistant"

#### Scenario: Reached from the keyboard
- **WHEN** a rating's result shows the leech notice with focus on Next
- **THEN** ← moves focus to "Fix with assistant", and Shift+Tab reaches it too

#### Scenario: Fix from the session
- **WHEN** the learner activates "Fix with assistant" in the leech notice
- **THEN** the session ends with that card in its summary, the card page opens with the repair pane, and its Back button reads "Session summary"

#### Scenario: Suspended automatically
- **GIVEN** automatic suspension on
- **WHEN** a rating in a session makes the card a leech
- **THEN** the notice also says it was suspended automatically, the result offers Bury but no Suspend (the card keeps its leech suspension), and the card is not retried in the session

### Requirement: Leech suspensions announce a card change
When a rating, undo, appeal correction or schedule reset suspends a card as a leech or lifts a leech suspension, the main process SHALL announce that the card changed, so an open Library or card page shows the new state without reopening.

#### Scenario: Automatic suspension refreshes the Library
- **GIVEN** automatic suspension on and the Library open
- **WHEN** a rating suspends a card as a leech
- **THEN** a card change is announced for that card and its row shows "suspended (leech)"

#### Scenario: Undo lifts and announces
- **WHEN** the rating that suspended a card as a leech is undone
- **THEN** a card change is announced for that card

### Requirement: Appeals report leech crossings
Confirming an appeal on a study mark SHALL report, like a rating, whether the correction made the card a leech and whether it was suspended automatically. A study session SHALL not retry a card that an appeal suspended as a leech. The threshold and automatic suspension SHALL be read once for each rating or correction, so the suspension and the reported outcome always agree.

#### Scenario: Appeal crosses the threshold
- **GIVEN** automatic suspension on, threshold 3 and a card with 2 lapses whose latest study mark was rated Good
- **WHEN** an appeal on that mark is confirmed as wrong
- **THEN** the result reports that the card became a leech and was suspended automatically

#### Scenario: No retry after the appeal
- **GIVEN** a session where an appeal changed a card's rating to Again and suspended it as a leech
- **WHEN** the learner moves on
- **THEN** the card is not queued again in that session

#### Scenario: Settings read once
- **WHEN** a rating crosses the threshold
- **THEN** the leech settings are read once for it

## MODIFIED Requirements

### Requirement: Bury and suspend the current study card
The Study screen SHALL offer "Bury" and "Suspend" for the session's current card, before it is answered and on its result; a result whose rating suspended the card as a leech SHALL offer only "Bury", keeping the `leech` reason. Either SHALL bury (in the learner's time zone) or suspend the card, take every presentation of it out of the session (retries too, so the total shrinks) and show the next card, or the summary when none is left. A failed request SHALL show its error and change nothing.

#### Scenario: Bury an unanswered card
- **GIVEN** a 5-card session showing card 2, unanswered
- **WHEN** the learner activates "Bury"
- **THEN** card 2 is buried until the next local day, card 3 is shown, and the progress text reads "Question 2 of 4"

#### Scenario: Suspend a retry
- **GIVEN** card 1 of a session was rated Again, so its retry was queued
- **WHEN** the retry is shown and the learner activates "Suspend"
- **THEN** card 1 is suspended, it is not shown again in the session, and the total no longer counts it

#### Scenario: Last card set aside
- **WHEN** the last card left in the session is suspended
- **THEN** the session summary is shown

#### Scenario: Request fails
- **WHEN** burying the current card fails
- **THEN** the error is shown, and the same card and progress stay shown

#### Scenario: Result of a rating that suspended the card as a leech
- **GIVEN** automatic suspension on
- **WHEN** a rating in the session suspends the card as a leech and its result is shown
- **THEN** the result offers "Bury" but no "Suspend", no suspend request is made, and the card stays suspended with reason `leech`
