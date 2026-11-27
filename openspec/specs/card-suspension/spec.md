# card-suspension Specification

## Purpose

Lets the learner take cards out of study without deleting them: suspended until they choose to restore them,
or buried until the next local day, with every queue, count, forecast and exam treating them the same way.

## Requirements

### Requirement: Suspending a card
The system SHALL let the learner suspend and unsuspend one or more cards. A suspended card SHALL record why it is suspended: `user` (by the learner) or `leech` (automatically, for a card it keeps failing). Suspending SHALL record `user`; unsuspending SHALL clear either reason. Suspension SHALL keep the card's schedule and history unchanged, so an unsuspended card is due again by the schedule it had.

#### Scenario: Suspend and unsuspend
- **GIVEN** a ready card due now
- **WHEN** the learner suspends it
- **THEN** the card shows as suspended by the learner and is not queued for study
- **WHEN** the learner then unsuspends it
- **THEN** it is not suspended and is queued again, with the same due date as before

#### Scenario: Due date passes while suspended
- **GIVEN** a card due next week is suspended
- **WHEN** it is unsuspended two weeks later
- **THEN** it is due at once, by its unchanged schedule

#### Scenario: Learner suspends a card suspended as a leech
- **GIVEN** a card suspended as a leech
- **WHEN** the learner suspends it
- **THEN** it is recorded as suspended by the learner

### Requirement: Burying a card
The system SHALL let the learner bury one or more cards until the start of the next local day in the learner's time zone (by the offset in effect when burying), and unbury them. A buried card SHALL be due at its scheduled due date or when its burial ends, whichever is later. Burying and unburying SHALL leave the card's schedule and history unchanged, and burial SHALL be independent of suspension.

#### Scenario: Buried for the rest of the day
- **GIVEN** a ready card due now
- **WHEN** the learner buries it at 15:00 local time
- **THEN** it is not queued for the rest of that local day, and it is queued from 00:00 the next local day

#### Scenario: Unbury
- **GIVEN** a buried card that is due by its schedule
- **WHEN** the learner unburies it
- **THEN** it is queued again at once

#### Scenario: Buried card not yet due
- **GIVEN** a card due in three days
- **WHEN** the learner buries it
- **THEN** it is still due in three days

### Requirement: Suspended and buried cards in queues and counts
Every place that queues or counts due cards SHALL apply the same rule: a suspended card is never due, and a buried card is due only once its burial has ended. This SHALL hold for the study queue, the daily limits and their held-back counts, the study statistics (due and to-study counts), study ahead, the forecast and next-due counts, and the due counts shown for each deck.

#### Scenario: Suspended card left out everywhere
- **GIVEN** a due ready card that is suspended
- **WHEN** the study queue, study statistics and deck due counts are built
- **THEN** the card is not queued and is not in any due, to-study or held-back count

#### Scenario: Buried card in study ahead
- **GIVEN** a due card buried today
- **WHEN** the learner studies ahead to today
- **THEN** the card is not queued
- **WHEN** the learner studies ahead to tomorrow
- **THEN** the card is queued

#### Scenario: Suspended card in the forecast
- **GIVEN** a suspended card due in a given month
- **WHEN** the forecast for that month is built
- **THEN** the card is in no day's count

#### Scenario: Buried card in the forecast
- **GIVEN** a due card buried today
- **WHEN** the forecast is built
- **THEN** the card is counted on tomorrow, not today

#### Scenario: Daily limits do not count suspended cards
- **GIVEN** a deck with a review limit of 2 and three due review cards, one of them suspended
- **WHEN** the study queue is built
- **THEN** the two other cards are queued and nothing is held back

### Requirement: Suspended cards can't be rated
The system SHALL refuse every new rating of a suspended card: submitting an answer, a manual rating, a self rating and the Easy upgrade, leaving its schedule and history unchanged. Corrections to its history SHALL still apply: undoing its latest rating, and the rating change from a closed appeal, which leave the card suspended. Buried cards SHALL be rated as usual.

#### Scenario: Submit refused
- **GIVEN** a suspended card
- **WHEN** an answer is submitted for it
- **THEN** the request is refused and nothing is marked or rated

#### Scenario: Manual rating refused
- **GIVEN** a suspended card
- **WHEN** a manual rating is given for it
- **THEN** the request is refused and no review is logged

#### Scenario: Appeal on a suspended card corrects its schedule
- **GIVEN** a card whose answer was marked wrong and rated, and which is then suspended
- **WHEN** an appeal on that mark closes with the answer judged correct
- **THEN** the rating is replaced and the schedule replayed, and the card is still suspended

#### Scenario: Undo on a suspended card
- **GIVEN** a suspended card with a rating
- **WHEN** its latest rating is undone
- **THEN** the rating is undone and the card is still suspended

### Requirement: Suspension and burial in exams
An exam SHALL never use a suspended card. A buried card SHALL stay eligible for exams by the usual exam rules.

#### Scenario: Suspended card left out of an exam
- **GIVEN** a deck with two otherwise eligible cards, one of them suspended
- **WHEN** an exam of two questions is started on it
- **THEN** only the card that is not suspended is in the exam

#### Scenario: Buried card in an exam
- **GIVEN** a buried card that is otherwise eligible
- **WHEN** an exam is started on its deck
- **THEN** the card can be in the exam

### Requirement: Suspend and bury requests
The app SHALL accept suspend, unsuspend, bury and unbury requests for 1 to 50,000 card ids at once; a bury request SHALL include the learner's time zone offset. If any id names no card, the whole request SHALL be refused and no card changed. Cards SHALL report whether and why they are suspended, and when their burial ends.

#### Scenario: Unknown card in a request
- **GIVEN** two existing cards and one id that names no card
- **WHEN** the three are suspended together
- **THEN** the request is refused and neither existing card is suspended

#### Scenario: Card reports its state
- **WHEN** a buried, suspended card is read
- **THEN** it reports its suspension reason and the instant its burial ends

### Requirement: Suspend and bury from the card page
The card page SHALL have a "Suspend" button, reading "Unsuspend" while the card is suspended, and a "Bury until tomorrow" button, reading "Unbury" while the card is buried, beside Move, Duplicate and Delete. Pressing one SHALL suspend, unsuspend, bury (in the learner's time zone) or unbury the card, keep focus on that button with its new label, and announce the change.

#### Scenario: Suspend a ready card
- **GIVEN** the card page of a ready card that is not suspended
- **WHEN** the learner activates "Suspend"
- **THEN** the card is suspended, a "Suspended" badge shows, and the button reads "Unsuspend" with focus kept on it

#### Scenario: Unsuspend
- **GIVEN** the card page of a suspended card
- **WHEN** the learner activates "Unsuspend"
- **THEN** the card is no longer suspended, the badge is gone and the button reads "Suspend" with focus on it

#### Scenario: Bury and unbury
- **GIVEN** the card page of a card that is not buried
- **WHEN** the learner activates "Bury until tomorrow"
- **THEN** the card is buried until the next local day, a "Buried until tomorrow" badge shows and the button reads "Unbury" with focus on it
- **WHEN** the learner activates "Unbury"
- **THEN** the burial ends and the button reads "Bury until tomorrow"

### Requirement: Suspension and burial badges on the card page
The card page header SHALL show "Suspended" for a card suspended by the learner and "Suspended (leech)" for one suspended as a leech. It SHALL show "Buried until tomorrow" while the card's burial ends on the next local day, or "Buried until <date>" for a later end. A burial that has already ended SHALL show no badge, and the card SHALL be offered for burying again.

#### Scenario: Leech suspension
- **WHEN** the card page of a card suspended as a leech is shown
- **THEN** it shows "Suspended (leech)" and an "Unsuspend" button

#### Scenario: Burial over
- **GIVEN** a card whose burial ended yesterday
- **WHEN** its card page is shown
- **THEN** no burial badge shows and the button reads "Bury until tomorrow"

### Requirement: Suspend and bury selected cards in the Library
The Library toolbar SHALL have "Suspend", "Unsuspend" and "Bury" buttons beside "Move to…", disabled when no rows are selected. Each SHALL act on every selected shown card (burying in the learner's time zone), clear the selection, show a flash such as "Suspended 12 cards", "Unsuspended 1 card" or "Buried 3 cards until tomorrow", and move focus to the flash. If the request fails, the Library SHALL show the error and keep the selection.

#### Scenario: Bury three cards
- **GIVEN** 3 rows are selected in the Library
- **WHEN** the learner activates "Bury"
- **THEN** those 3 cards are buried until the next local day, no rows are selected, the flash reads "Buried 3 cards until tomorrow" and focus is on the flash

#### Scenario: Suspend one card from the keyboard
- **WHEN** the learner selects a row with Space, Tabs to "Suspend" and presses Enter
- **THEN** the card is suspended, its row shows a "suspended" badge and the flash reads "Suspended 1 card"

#### Scenario: Nothing selected
- **WHEN** no rows are selected
- **THEN** "Suspend", "Unsuspend" and "Bury" are disabled

#### Scenario: Request fails
- **WHEN** 2 rows are selected and suspending them fails
- **THEN** the error is shown and the 2 rows stay selected
