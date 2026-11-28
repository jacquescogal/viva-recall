## ADDED Requirements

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
