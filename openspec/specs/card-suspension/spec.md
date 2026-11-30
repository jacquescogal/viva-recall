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
The system SHALL refuse every new rating of a suspended card: submitting an answer, a manual rating, a self rating and the Easy upgrade, leaving its schedule and history unchanged. Corrections to its history SHALL still apply: undoing its latest rating, and the rating change from a closed appeal, which leave the card suspended unless they lift a leech suspension (see "Leech suspension lifted by corrections"). Buried cards SHALL be rated as usual.

#### Scenario: Submit refused
- **GIVEN** a suspended card
- **WHEN** an answer is submitted for it
- **THEN** the request is refused and nothing is marked or rated

#### Scenario: Manual rating refused
- **GIVEN** a suspended card
- **WHEN** a manual rating is given for it
- **THEN** the request is refused and no review is logged

#### Scenario: Appeal on a suspended card corrects its schedule
- **GIVEN** a card whose answer was marked wrong and rated, and which is then suspended by the learner
- **WHEN** an appeal on that mark closes with the answer judged correct
- **THEN** the rating is replaced and the schedule replayed, and the card is still suspended

#### Scenario: Undo on a suspended card
- **GIVEN** a card with a rating, suspended by the learner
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
- **THEN** the card is suspended, its row shows a "Suspended" badge and the flash reads "Suspended 1 card"

#### Scenario: Nothing selected
- **WHEN** no rows are selected
- **THEN** "Suspend", "Unsuspend" and "Bury" are disabled

#### Scenario: Request fails
- **WHEN** 2 rows are selected and suspending them fails
- **THEN** the error is shown and the 2 rows stay selected

### Requirement: Lapses and leech status
Every card read SHALL report the card's lapses: how many times it was rated Again while in the Review state, by its live schedule (0 without one). Card search hits SHALL report them too. A card SHALL be a leech while it is ready and its lapses are at or above the leech threshold. Leech status SHALL be derived from the current lapses and threshold, never stored.

#### Scenario: Card reports its lapses
- **GIVEN** a review card rated Again twice in the Review state
- **WHEN** the card is read, listed or found by search
- **THEN** it reports 2 lapses

#### Scenario: Leech status follows the threshold
- **GIVEN** a ready card with 5 lapses
- **WHEN** the threshold is 8
- **THEN** it is not a leech
- **WHEN** the threshold is changed to 5
- **THEN** it is a leech

#### Scenario: A card that is not ready is not a leech
- **GIVEN** a card with 9 lapses whose checks are being regenerated
- **WHEN** it is read with threshold 8
- **THEN** it reports 9 lapses and is not a leech

### Requirement: Leech settings
The app settings SHALL hold a leech threshold, a whole number of lapses from 2 to 99 (default 8), and whether leeches are suspended automatically (default off). A saved settings payload MAY omit them, and the stored values SHALL then be kept; a payload with values out of range SHALL be refused, and stored values out of range SHALL be read clamped.

#### Scenario: Defaults
- **WHEN** settings are read on a fresh install
- **THEN** the leech threshold is 8 and automatic suspension is off

#### Scenario: Older payload keeps the stored values
- **GIVEN** a stored threshold of 5 with automatic suspension on
- **WHEN** settings are saved without leech settings
- **THEN** the threshold is still 5 and automatic suspension is still on

#### Scenario: Out of range refused
- **WHEN** settings are saved with a threshold of 1 or 100
- **THEN** the save is refused

### Requirement: Leech crossing in rating results
When a rating raises a card's lapses from below the threshold to at or above it, the rating's result (a submitted answer, a manual rating or a self rating) SHALL report that the card became a leech, and SHALL report whether it was suspended automatically.

#### Scenario: Crossing reported
- **GIVEN** threshold 3 and a review card with 2 lapses
- **WHEN** it is rated Again
- **THEN** the result reports that it became a leech and the card reports 3 lapses

#### Scenario: No crossing
- **GIVEN** threshold 3 and a review card with 3 lapses
- **WHEN** it is rated Again
- **THEN** the result does not report that it became a leech

### Requirement: Automatic leech suspension
With automatic suspension on, a change that raises a ready, unsuspended card's lapses from below the threshold to at or above it SHALL suspend it with reason `leech`, in the same step as the rating or appeal correction. A card already suspended SHALL keep its reason. Changing the threshold or switching automatic suspension on SHALL NOT suspend or unsuspend any card; they apply to later crossings.

#### Scenario: Crossing with automatic suspension on
- **GIVEN** automatic suspension on, threshold 3 and a due review card with 2 lapses
- **WHEN** it is rated Again
- **THEN** it is suspended as a leech, the result reports the automatic suspension, and the card is no longer in the due queue

#### Scenario: No retry of an automatically suspended card
- **GIVEN** automatic suspension on and a study session
- **WHEN** a rating of Again suspends the card as a leech and the learner moves on
- **THEN** the card is not queued again in that session

#### Scenario: Crossing with automatic suspension off
- **GIVEN** automatic suspension off, threshold 3 and a review card with 2 lapses
- **WHEN** it is rated Again
- **THEN** it is a leech and is not suspended

#### Scenario: Appeal correction crosses the threshold
- **GIVEN** automatic suspension on, threshold 3 and a review card with 2 lapses whose latest review was rated Good
- **WHEN** an appeal changes that rating to Again and the schedule is replayed to 3 lapses
- **THEN** the card is suspended as a leech

#### Scenario: Lowering the threshold suspends nothing
- **GIVEN** automatic suspension on and a ready card with 5 lapses under threshold 8
- **WHEN** the threshold is changed to 4
- **THEN** the card is a leech but is not suspended

### Requirement: Leech suspension lifted by corrections
When an undo, an appeal correction or a schedule reset lowers a card's lapses to below the current threshold, a `leech` suspension SHALL be lifted. A suspension by the learner SHALL never be lifted this way. Resetting a card's schedule SHALL set its lapses to 0, so it is no longer a leech.

#### Scenario: Undo the crossing rating
- **GIVEN** a card suspended as a leech by its latest rating
- **WHEN** that rating is undone
- **THEN** the card is no longer suspended and is due by its restored schedule

#### Scenario: Learner suspension kept on undo
- **GIVEN** a card that became a leech by its latest rating and was then suspended by the learner
- **WHEN** that rating is undone
- **THEN** the card is still suspended by the learner

#### Scenario: Appeal correction lowers the lapses
- **GIVEN** threshold 3 and a card suspended as a leech after its third lapse
- **WHEN** an appeal changes that Again rating to Good
- **THEN** the card is no longer suspended

#### Scenario: Schedule reset clears leech status
- **GIVEN** a leech card suspended as a leech
- **WHEN** its text is edited without keeping its schedule
- **THEN** it reports 0 lapses, is not a leech and is no longer suspended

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

### Requirement: A set-aside card in the session record
A presentation of a buried or suspended card that was already rated SHALL keep its summary entry; an unrated presentation SHALL be left out of the summary. The card's ratings SHALL no longer be offered by Undo rating, while other cards' ratings stay undoable. Burying or suspending SHALL not itself be undone by Undo rating. The summary SHALL show how many cards were buried and suspended in the session, leaving out a count of zero.

#### Scenario: Undo skips the suspended card
- **GIVEN** card 1 was rated Again and card 2 rated Good, and then card 1's retry was suspended
- **WHEN** the learner chooses Undo rating
- **THEN** card 2's rating is undone, and card 1's rating is not offered afterwards

#### Scenario: Rated then buried
- **WHEN** a card's result is rated Good and the learner then activates "Bury", and the session ends
- **THEN** the summary counts the card as recalled and reads "Buried: 1"

#### Scenario: Unanswered card skipped
- **WHEN** an unanswered card is suspended and the session ends
- **THEN** the summary does not count the card as reviewed and reads "Suspended: 1"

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
