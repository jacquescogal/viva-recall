# exam-planner Specification

## Purpose

Lets a learner give a deck an exam date and get advice for it: how many days are left, how many new cards a day it takes to start every card a few days before the exam, the reviews to expect and the recall to expect on the day. The advice never changes how cards are scheduled.

## Requirements

### Requirement: Deck exam date
Every deck SHALL have an optional exam date, a local calendar date (YYYY-MM-DD), empty by default. Setting it SHALL store the date as given, any real calendar date, past dates included; clearing it SHALL leave the deck without one. A value that is not a real calendar date, or a deck that does not exist, SHALL be refused and change nothing. Each deck's date SHALL be its own: subdecks do not inherit it.

#### Scenario: Setting and clearing
- **WHEN** "Bio" is given the exam date 2026-12-10 and later cleared
- **THEN** Bio's exam date is 2026-12-10 after the first change and empty after the second, and its subdecks never have one

#### Scenario: Invalid date refused
- **WHEN** "Bio" with exam date 2026-12-10 is given 2026-02-30 or "next week"
- **THEN** it is refused and Bio keeps 2026-12-10

#### Scenario: Existing decks after the update
- **WHEN** the app opens a database made before exam dates existed
- **THEN** every deck is kept with no exam date

### Requirement: Cards a plan covers
A deck's plan SHALL cover the ready cards of the deck and of the subdecks a study session of that deck includes. Suspended cards, cards in archived decks and cards not ready yet SHALL not be counted anywhere in the plan.

#### Scenario: Subdecks included
- **WHEN** "Bio" holds 40 unstarted cards and its active subdeck "Cell" holds 60, and Bio's plan is asked for
- **THEN** the plan counts 100 unstarted cards

#### Scenario: Suspended cards not counted
- **WHEN** "Bio" holds 100 unstarted cards, 20 of them suspended
- **THEN** the plan counts 80 cards and 80 unstarted cards, and the needed new cards per day are worked out from 80

#### Scenario: Archived subdeck not counted
- **WHEN** "Bio" has an archived subdeck "Old" with 50 cards
- **THEN** none of Old's cards are counted in Bio's plan

### Requirement: Days left
A plan SHALL count days in the user's local calendar days, as the daily limits do: days left is the number of local days from today to the exam date. An exam date after today SHALL be upcoming, the exam date today SHALL be reported as today, and an earlier one as passed, with days left 0 or negative. Today's boundaries SHALL be exact; later days use today's UTC offset, so day buckets after a daylight-saving change may be off by an hour.

#### Scenario: Exam in 12 days
- **WHEN** today is 2026-11-28 locally and the exam date is 2026-12-10
- **THEN** the plan says 12 days left and upcoming

#### Scenario: Local day, not UTC
- **WHEN** it is 23:30 on 2026-11-28 at UTC−05:00 (already 2026-11-29 in UTC) and the exam date is 2026-12-10
- **THEN** today is 2026-11-28 and the plan says 12 days left

#### Scenario: Just after local midnight
- **WHEN** it is 00:10 on 2026-11-29 at UTC+08:00 (still 2026-11-28 in UTC) and the exam date is 2026-12-10
- **THEN** today is 2026-11-29 and the plan says 11 days left

#### Scenario: Exam today or passed
- **WHEN** the exam date is today, or three days ago
- **THEN** the plan says today with 0 days left, or passed with −3 days left

### Requirement: New cards per day needed
For an upcoming exam the plan SHALL give the new cards per day needed to start every unstarted card by the end of the last day before the buffer: the start days are the days left minus the buffer days (0–30, default 2), today included, and at least 1. New cards already started today SHALL count against today's share. The figure SHALL be rounded up and at most 9999.

#### Scenario: Even split
- **WHEN** 100 cards are unstarted, the exam is in 12 days, the buffer is 2 days and nothing was started today
- **THEN** the start days are 10 and the plan needs 10 new cards per day

#### Scenario: Rounded up
- **WHEN** 101 cards are unstarted, the exam is in 12 days and the buffer is 2 days
- **THEN** the plan needs 11 new cards per day

#### Scenario: Started today counts
- **WHEN** 95 cards are unstarted, 5 new cards were started today, the exam is in 12 days and the buffer is 2 days
- **THEN** the plan needs 10 new cards per day

#### Scenario: Inside the buffer
- **WHEN** 40 cards are unstarted, the exam is in 2 days and the buffer is 3 days
- **THEN** the start day is today only, the plan needs 40 new cards per day and says the exam is inside the buffer

#### Scenario: Nothing left to start
- **WHEN** every card has been started
- **THEN** the plan needs 0 new cards per day and has no suggestion

### Requirement: Suggested limit and current limit
For an upcoming exam with unstarted cards the plan SHALL suggest the needed new cards per day as the deck's daily new-card limit, and SHALL say whether the deck's current new-card limit (its override, else the Settings default) already meets it. For an exam today or passed it SHALL suggest no limit.

#### Scenario: Current limit meets the plan
- **WHEN** the plan needs 10 new cards per day and the deck's limit is the default of 30
- **THEN** the suggestion is 10 and the plan says the current limit meets it

#### Scenario: Current limit too low
- **WHEN** the plan needs 10 new cards per day and the deck has a new-card override of 5
- **THEN** the suggestion is 10 and the plan says the current limit does not meet it

#### Scenario: No suggestion on or after the exam
- **WHEN** the exam date is today or has passed
- **THEN** the plan has no needed figure and no suggestion

### Requirement: Expected reviews per day
For an upcoming exam the plan SHALL give the mean reviews per day from today to the day before the exam, from a deterministic projection with the scheduler's own intervals at each card's desired retention: every showing rated Good, fuzz off, new cards started at the suggested rate in due order. Every showing SHALL count. The review limit SHALL not cap it. On or after the exam it SHALL be empty. It is optimistic: no card is assumed forgotten.

#### Scenario: Only new cards
- **WHEN** 100 cards are unstarted, the exam is in 12 days and the buffer is 2 days
- **THEN** the expected reviews per day are at least 10, since each day starts 10 new cards

#### Scenario: Same inputs, same plan
- **WHEN** the same deck is planned twice at the same moment
- **THEN** both plans are identical

#### Scenario: Exam passed
- **WHEN** the exam date has passed
- **THEN** the plan has no expected reviews per day

### Requirement: Predicted recall on exam day
The plan SHALL give the mean predicted recall of its cards at the start of the exam day, from the same projection for an upcoming exam; on or after the exam day, the recall the cards' current schedules predict now. A card that is never started SHALL count as 0. With no cards the figure SHALL be empty. It is optimistic: no card is assumed forgotten.

#### Scenario: Well-known cards
- **WHEN** every card was just reviewed with a long interval and the exam is in 3 days
- **THEN** the predicted recall is above the desired retention and at most 1

#### Scenario: Exam today with unstarted cards
- **WHEN** the exam is today and half the cards were never started
- **THEN** the predicted recall is at most one half

#### Scenario: Empty deck
- **WHEN** the deck has no cards
- **THEN** the plan has no predicted recall

### Requirement: Applying the suggestion
Applying a deck's plan SHALL recompute it and set the deck's daily new-card limit to its suggestion through the daily-limits setter, returning the updated deck. When the plan has no suggestion, applying SHALL be refused with a reason and change nothing.

#### Scenario: Apply sets the limit
- **WHEN** Bio's plan suggests 10 new cards per day and it is applied
- **THEN** Bio's new-card limit is 10

#### Scenario: Nothing to apply
- **WHEN** Bio's exam date has passed, or Bio has no exam date, and its plan is applied
- **THEN** it is refused and Bio's limits are unchanged

### Requirement: Advice only
Setting an exam date, asking for a plan or clearing a date SHALL not change any card's schedule, due date or the study queue. Only applying a plan SHALL change anything beyond the date, and only the deck's new-card limit.

#### Scenario: Planning changes no schedule
- **WHEN** Bio is given an exam date and its plan is asked for
- **THEN** every card's schedule and due date is as before, and the study queue holds the same cards

### Requirement: Planner panel in the deck pane
The Library's deck pane header SHALL offer an "Exam planner" action for the current deck that opens the deck's planner panel in the header's form slot. The panel SHALL hold the deck's exam date field, a Set date button and, while the deck has a date, a Clear button. Setting and clearing SHALL go through the deck exam date channel.

#### Scenario: Date typed and confirmed
- **WHEN** the planner panel is open for "Bio", the date 2026-12-10 is typed in the exam date field and confirmed with Enter
- **THEN** Bio's exam date is 2026-12-10 and the plan figures appear

#### Scenario: Clearing the date
- **WHEN** Bio has an exam date and Clear is activated in its planner panel
- **THEN** Bio has no exam date and the panel shows no plan

### Requirement: Plan figures in the panel
While the deck has a date the panel SHALL show its plan: when the exam is, the cards covered and how many are not started, the new cards per day needed (or that the exam is inside the buffer), the expected reviews per day and the predicted recall on exam day, with a short note that the figures assume every review is answered right. It SHALL say "On track" when the deck's current new-card limit meets the plan and "Behind" when it does not.

#### Scenario: Figures with the optimism note
- **WHEN** Bio's exam is in 12 days and its plan needs 10 new cards a day with a limit of 30
- **THEN** the panel reads "Exam in 12 days", "10 new cards a day", "On track" and "Assumes you get every review right, so expect more reviews and lower recall than this."

#### Scenario: Exam passed
- **WHEN** Bio's exam date was three days ago
- **THEN** the panel says the exam was 3 days ago and offers no suggestion

### Requirement: Applying from the panel
Only when the deck is behind (its current new-card limit does not meet the plan) and the plan has a suggestion SHALL the panel offer "Use N new cards a day"; activating it SHALL apply the plan through the planner's apply channel and then show the new plan. When the deck is on track the panel SHALL show only the on-track message, never a lower pace. Nothing else in the panel SHALL change scheduling or limits.

#### Scenario: Behind schedule, suggestion applied
- **WHEN** Bio's plan needs 10 new cards a day, Bio's new-card limit is 5, the panel says "Behind" and "Use 10 new cards a day" is activated
- **THEN** Bio's new-card limit is 10, the deck header's limits show 10 new a day, the panel says "On track" and the button is gone

#### Scenario: On track, nothing offered
- **WHEN** Bio's plan needs 10 new cards a day and Bio's new-card limit is the default of 30
- **THEN** the panel says "On track" and offers no "Use N new cards a day" button

### Requirement: Plan requested only when needed
The panel SHALL request a deck's plan when it opens and after its date or limit is changed through it, and at no other time: not on other renders of the deck pane, not while a date is being typed, and not after the panel has closed. While a plan is being worked out the panel SHALL show a busy state. A reply to an earlier request that arrives after a later one was made SHALL be ignored.

#### Scenario: Opening asks once
- **WHEN** the planner panel opens for a deck with an exam date and the deck pane renders again
- **THEN** exactly one plan request was made

#### Scenario: Typing does not ask
- **WHEN** a date is typed into the field without confirming it
- **THEN** no plan request and no exam date change are made

#### Scenario: Stale reply ignored
- **WHEN** a plan request is still pending when the date is changed, and the first reply arrives after the second
- **THEN** the panel shows the plan for the new date

#### Scenario: Closed while saving
- **WHEN** the panel is closed while a date it sent is still being saved
- **THEN** no plan request is made after the close

#### Scenario: Busy state
- **WHEN** a plan request is pending
- **THEN** the panel says the plan is being worked out and is marked busy

### Requirement: Exam countdown in the Study lobby
The Study lobby SHALL show, for the decks selected in its deck picker that have an exam date, how far away the exam is in local calendar days: "Exam in N days" (or "1 day"), "Exam today", or "Exam was N days ago". With one such deck the line reads just that; with several, each is prefixed with its deck's short path. With "All decks" or no selected deck with a date, nothing is shown. Showing it SHALL not request a plan.

#### Scenario: One selected deck with a date
- **WHEN** today is 2026-11-28 and the lobby's deck picker selects "Bio", whose exam date is 2026-12-10
- **THEN** the lobby reads "Exam in 12 days"

#### Scenario: Exam today or passed
- **WHEN** the selected deck's exam date is today, or was three days ago
- **THEN** the lobby reads "Exam today", or "Exam was 3 days ago"

#### Scenario: Same-named subdecks
- **WHEN** "Bio / Unit 1" and "Chem / Unit 1" are selected and both have exam dates
- **THEN** each part of the line is prefixed with its deck's short path, "Bio / Unit 1" and "Chem / Unit 1"

#### Scenario: Deck without a date
- **WHEN** the selected deck has no exam date
- **THEN** no exam line is shown
