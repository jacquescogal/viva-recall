# study-stats Specification

## Purpose

Shows workload and progress on the Study screen: how long the due cards will take, whether recall is improving, when cards fall due, and what a finished session achieved, and the study history behind it (a review heatmap, streaks and recall by deck). Streaks are plain figures, with no rewards, badges or reminders.

## Requirements

### Requirement: Statistics follow the deck selection
Every statistic on the Study screen's deck view SHALL cover the decks selected in its deck picker, with an empty selection meaning all decks, and SHALL update when the selection changes. Only `ready` cards SHALL count towards due counts and maturity.

#### Scenario: Narrow to one deck
- **WHEN** the user changes the selection from all decks to "Biology"
- **THEN** the time estimate, progress figures and calendar show only Biology cards

### Requirement: Counted reviews
Progress statistics SHALL count each review once, using its current rating. An entry replaced by another entry (an Easy upgrade or an appeal overturn) SHALL NOT be counted, but its replacement SHALL be. Reviews retired by a schedule reset SHALL still be counted, because they happened.

#### Scenario: Easy upgrade
- **WHEN** a review was rated Good and then upgraded to Easy
- **THEN** it counts as one review, rated Easy

#### Scenario: Schedule reset
- **WHEN** a card's schedule was reset after five reviews
- **THEN** those five reviews still count towards retention

### Requirement: Time estimate
The deck view SHALL show an estimated time for the cards to study today (today's limited queue, not every due card): that count times the median answer duration of the last 50 timed reviews. Timed reviews SHALL be drawn from all decks. With fewer than 20, it SHALL use 45 seconds per card and label the figure as an estimate. Times SHALL be shown in whole minutes, with "under a minute" below one.

#### Scenario: Enough history
- **WHEN** 12 cards are due, all 12 are to study today, and the median of the last 50 timed reviews is 45 seconds
- **THEN** the deck view shows "12 to study today · 12 due · ~9 min"

#### Scenario: New user
- **WHEN** 12 cards are to study today and only 5 reviews have been timed
- **THEN** the deck view shows "~9 min", labelled as an estimate

#### Scenario: Limits hold cards back
- **WHEN** 500 cards are due, 30 are to study today and the median answer duration is 45 seconds
- **THEN** the deck view shows "30 to study today · 500 due · ~23 min"

#### Scenario: Nothing due
- **WHEN** no cards are due
- **THEN** no time estimate is shown

#### Scenario: Limits used up
- **WHEN** cards are due but the daily limits leave none to study today
- **THEN** no time estimate is shown

### Requirement: Retention
The deck view's Progress panel SHALL show retention on review cards over the last 30 days: the share of counted reviews of cards in FSRS review state that were rated Hard, Good or Easy. It SHALL show what share of those reviews were auto-marked, and a trend across the 30 days of 7-day rolling retention. With fewer than 10 such reviews, it SHALL say there is not enough data yet. This figure is separate from the Study history panel's recall by deck, which counts all reviews.

#### Scenario: Mixed sources
- **WHEN** the last 30 days hold 40 reviews of review-state cards, 30 recalled, 32 auto-marked and 8 self- or manually rated
- **THEN** retention shows 75%, with 80% auto-marked

#### Scenario: New and learning cards excluded
- **WHEN** a card is answered for the first time, or while still in its learning steps
- **THEN** that review does not count towards retention

#### Scenario: Too little data
- **WHEN** only 6 reviews of review-state cards fall in the last 30 days
- **THEN** retention reads "not enough data yet" instead of a percentage

### Requirement: Mature cards
The deck view SHALL show how many `ready` cards are mature, meaning their FSRS stability is at least 21 days, and how that count changed over the last 30 days, from each card's state at the end of each day. Suspended and buried cards SHALL count like any other ready card: pausing a card does not change how well it is known.

#### Scenario: Card matures
- **WHEN** a review raises a card's stability from 15 to 30 days
- **THEN** the mature count rises by one, and the trend shows the rise on that day

#### Scenario: Suspending a mature card
- **GIVEN** a mature card that has been mature for the last ten days
- **WHEN** the learner suspends it
- **THEN** the mature count and every day of the 30-day trend are unchanged

### Requirement: Forecast calendar
The deck view SHALL show a month calendar marking how many `ready` cards fall due on each local date. Today SHALL include every overdue card. Counts SHALL not be reduced by daily limits, which apply day by day. The calendar SHALL open on the current month, move forward and back by month, not go earlier than the current month, and hide weeks that are entirely past. The month's own days SHALL appear only in its visible weeks. Days SHALL be shaded by count relative to the busiest day shown.

#### Scenario: Local dates
- **WHEN** the user is at UTC+8 and a card is due at 20:00 UTC on 25 November
- **THEN** the card counts on 26 November

#### Scenario: Overdue cards
- **WHEN** 5 cards became due yesterday and 7 are due later today
- **THEN** today shows 12

#### Scenario: Late in the month
- **WHEN** today is Monday 23 November
- **THEN** November's own days appear only in the weeks starting 23 and 30 November, and the remaining rows hold December and January days, muted

#### Scenario: Empty month
- **WHEN** the user moves to a month with no cards due
- **THEN** every day shows no count, and the calendar says nothing is due that month

#### Scenario: Held back today
- **WHEN** 500 cards are due today and the daily limits hold back 470 of them
- **THEN** today's cell still shows 500, and its accessible label says 470 are held back by daily limits

#### Scenario: Later days are not limited
- **WHEN** 400 cards fall due tomorrow and the review limit is 300
- **THEN** tomorrow shows 400

### Requirement: Calendar day detail
Selecting a day SHALL show its due count, its time estimate, and a count for each deck. For a future day with cards due on or before it, the detail SHALL offer to study ahead to that day, showing how many cards that session would queue and its estimate. For today, when cards are due, it SHALL point to the normal Start session, and when the daily limits hold cards back it SHALL say how many are held back by daily limits.

#### Scenario: Pick a future day
- **WHEN** the user selects Wednesday, with 7 cards due that day (4 Biology, 3 Chemistry) and 16 due before it
- **THEN** the detail shows "7 cards", a time estimate, "Biology 4 · Chemistry 3", and "Study ahead: 23 cards"

#### Scenario: Pick a quiet day
- **WHEN** the user selects a future day with no cards due on it, but cards due before it
- **THEN** the detail shows no cards for that day, and still offers to study ahead

#### Scenario: Today with cards held back
- **WHEN** the user selects today and the daily limits hold back 470 cards
- **THEN** the detail says 470 are held back by daily limits, in the same fixed-height detail area

### Requirement: Keyboard calendar
The calendar SHALL be usable from the keyboard: arrow keys move between days once a day has focus, Enter or Space selects the focused day, and the study-ahead action is a button reachable with Tab. With nothing focused, Enter SHALL still start the normal session.

#### Scenario: Arrow to a day
- **WHEN** today has focus and the user presses → twice, then Enter
- **THEN** the day after tomorrow is selected and its detail is shown

### Requirement: Session summary
When a session with at least one card ends, the Study screen SHALL show a summary: distinct cards reviewed (a card retried after a miss counts once) and time taken; recalled vs missed per card, missed if any attempt was rated Again; retries, if any; for answers the marker marked, correct, wrong and unsure counts, with wrong split by reason; disputes opened and how many changed the outcome; and cards due tomorrow and in the next 7 days. A session with no cards SHALL still say nothing is due.

#### Scenario: Mixed session
- **WHEN** a session of 12 cards ends with 9 recalled and 3 missed, 2 of the misses incomplete and 1 a misconception
- **THEN** the summary shows 12 reviewed, 9 recalled, 3 missed, "2 incomplete · 1 misconception", and the time taken

#### Scenario: Appeal changes an outcome
- **WHEN** a wrong verdict is disputed during the session and the appeal changes the rating to Good
- **THEN** the summary counts that card as recalled, and shows 1 dispute with 1 changed outcome

#### Scenario: Study-ahead session
- **WHEN** a study-ahead session ends
- **THEN** the summary is shown the same way, and its "due next" figures reflect the rescheduled cards

#### Scenario: Summary after a retry
- **WHEN** a 5-card session ends in which card 1 was missed, retried once and then answered correctly, and the other cards were answered correctly
- **THEN** the summary shows 5 cards, 4 recalled, 1 missed and 1 retry

### Requirement: Missed questions list
The session summary SHALL list the questions of the cards missed in the session (any attempt rated Again), each card once, in the order they were first studied, with how many times the card was retried. Selecting one SHALL open that card's detail.

#### Scenario: Review a miss
- **WHEN** the summary lists "What does QE do to yields?" and the user selects it
- **THEN** the card detail screen for that card opens

#### Scenario: Clean session
- **WHEN** every card in the session was recalled
- **THEN** no missed list is shown

#### Scenario: Missed card retried
- **WHEN** a card was missed, retried twice and recalled on its second retry
- **THEN** the missed list shows its question once, with "2 retries"

### Requirement: Statistics include subdecks
Statistics for a selected deck SHALL cover that deck and all decks below it, at any depth: the due count, counted reviews, retention, maturity, the forecast calendar and the due-tomorrow and due-this-week figures.

#### Scenario: Stats for a parent deck
- **WHEN** deck A has subdeck B, B's cards have counted reviews and future due dates, and stats are shown for A only
- **THEN** counted reviews, retention and the forecast include B's cards

#### Scenario: Due next for a parent deck
- **WHEN** a card in subdeck B is due tomorrow and only its parent A is selected
- **THEN** the due-tomorrow figure counts it

### Requirement: Fixed calendar height
The forecast calendar SHALL always lay out 6 consecutive week rows, starting with the month's first visible week, so its height is the same for every month. Days of the adjacent months that fall in those rows SHALL show their day numbers, muted, distinguishable from the month's own days in light and dark themes, and SHALL be inert: not selectable, not in the tab order and without a due count. While a month is loading, it SHALL keep its header and the same 6-row footprint instead of collapsing.

#### Scenario: Months of different lengths
- **WHEN** the user views months spanning 4, 5 and 6 weeks, such as February 2027, December 2026 and August 2027
- **THEN** each shows 6 week rows and the calendar's height does not change

#### Scenario: Late in the month
- **WHEN** today is Monday 23 November
- **THEN** November shows the weeks starting 23 and 30 November, followed by the weeks starting 7, 14, 21 and 28 December, whose days (and 1–6 December) are shown muted

#### Scenario: Short month
- **WHEN** the user views February 2027, which spans the 4 weeks from 1 to 28 February
- **THEN** the last 2 rows show 1–14 March, muted, instead of blank space

#### Scenario: Clicking an adjacent month's day
- **WHEN** the user clicks a muted December day while viewing November
- **THEN** nothing is selected, the day detail stays as it was and the calendar stays on November

#### Scenario: Loading a month
- **WHEN** the user moves to another month and its counts are still loading
- **THEN** the calendar keeps its header and a 6-row grid instead of collapsing

### Requirement: Jump to next due date
The forecast calendar SHALL offer a "Next due →" button that jumps to the next local date with `ready` cards due after the selected day (when it is in the viewed month and not before today), else after today, or from the start of a later viewed month. It SHALL show that month, select the day and focus its "Study ahead" button, so pressing again steps on. Choosing the selected day again SHALL not start a session. With nothing due later, the button SHALL be disabled, saying so.

#### Scenario: Next cards months away
- **WHEN** today is 23 November, the next cards are due on 18 February, and the user presses "Next due →"
- **THEN** the calendar shows February with 18 February selected and its "Study ahead" button focused, and pressing that button starts a study-ahead session to 18 February

#### Scenario: From a future month
- **WHEN** the user is viewing December with no day selected, cards are due on 3 December and 10 January, and presses "Next due →"
- **THEN** 3 December is selected, and pressing "Next due →" again shows January with 10 January selected

#### Scenario: Stepping through due days
- **WHEN** today is 23 November, cards are due on 24 and 26 November and 3 December, and the user presses "Next due →" three times
- **THEN** 24 November, then 26 November, then 3 December (with December shown) is selected in turn

#### Scenario: From a picked day
- **WHEN** the user selects 25 November, which has nothing due, and presses "Next due →"
- **THEN** 26 November is selected

#### Scenario: Choosing the day again
- **WHEN** after the jump the user clicks the selected day again
- **THEN** the day stays selected and no session starts

#### Scenario: Nothing due later
- **WHEN** no cards are due after the point "Next due →" steps from
- **THEN** the button is disabled and reads "Nothing due later", with the tooltip "Nothing is due after" the selected day (or today, or the start of the viewed month)

#### Scenario: Keyboard
- **WHEN** the user tabs to "Next due →" and presses Enter, then Enter again
- **THEN** the "Study ahead" button gets focus, and the second Enter starts the study-ahead session

### Requirement: Next due date follows deck states
The next due date SHALL be computed from the same decks, deck states and time zone as the rest of the forecast, so cards in decks the forecast leaves out do not count.

#### Scenario: Archived and inactive decks
- **WHEN** the selection is empty, an inactive deck has cards due in January, an archived deck has cards due in December, and active decks have nothing due after today
- **THEN** there is no next due date

#### Scenario: Chosen inactive deck
- **WHEN** the user selects the inactive deck with cards due in January
- **THEN** the next due date is that January day, as the forecast counts those cards too

### Requirement: Constant forecast panel size
The Forecast panel SHALL keep the same size across months, selections and loading. The "Next due →" button SHALL keep one width whether enabled, disabled or loading. The selected-day detail area SHALL always be shown, at a fixed height sized for its largest state, and SHALL say only "Select a day to see what's due" when no day is selected (blank while loading).

#### Scenario: Selecting a day
- **WHEN** no day is selected and the user selects a future day with cards due, then today
- **THEN** the detail area has the same height in all three states

#### Scenario: Nothing selected
- **WHEN** no day is selected
- **THEN** the detail area reads "Select a day to see what's due" and keeps its height

#### Scenario: Next due becomes unavailable
- **WHEN** the user moves from a month with later cards to one with none
- **THEN** the button changes to "Nothing due later" without changing width

#### Scenario: Loading
- **WHEN** a month is loading
- **THEN** the header controls and the detail area take the same space as once loaded

### Requirement: Study history heatmap
The Study screen's deck view SHALL show a Study history panel directly under the forecast, with a heatmap of one cell per local date from the 1st of the month 5 months before today's through today. Days after today SHALL be blank and today SHALL be outlined. Each day SHALL be shaded by its counted reviews relative to the busiest day shown, in 4 steps plus empty. Hovering a day SHALL show its date and review count. Local dates SHALL use the forecast's time zone handling.

#### Scenario: Months of reviews
- **WHEN** the user has reviewed cards on various days over the last several months and today is Monday 23 November 2026
- **THEN** the heatmap shows one cell for each local day from 1 June through 23 November, shaded by that day's review count, and hovering a day with 5 reviews on Monday 23 November shows "Mon 23 Nov: 5 reviews"

#### Scenario: Today and later days
- **WHEN** today is 23 November
- **THEN** the 23 November cell is outlined and the cells for 24–30 November are blank

#### Scenario: Local dates
- **WHEN** the user is at UTC+8 and a review happened at 20:00 UTC on 22 November
- **THEN** it counts on 23 November

### Requirement: Study streaks
The Study history panel SHALL show the current streak and the longest streak, in local days with at least one counted review. The current streak SHALL count back from today when today has a review, and from yesterday when today has none yet, so it is not broken until today ends. The longest streak SHALL cover all history.

#### Scenario: Five days running
- **WHEN** there are reviews on each of the last 5 local days, including today
- **THEN** the current streak is 5 days

#### Scenario: Nothing yet today
- **WHEN** there are reviews on each of the 5 days up to yesterday and none yet today
- **THEN** the current streak is still 5 days

#### Scenario: Streak broken
- **WHEN** the last review was two days ago
- **THEN** the current streak is 0, and the longest streak is unchanged

### Requirement: Recall by deck
The Study history panel SHALL list, under the heading "Recall by deck · all reviews, 30 days", for each deck with counted reviews in the last 30 local days, the share of those reviews not rated Again and the review count. A deck with fewer than 10 such reviews SHALL read "not enough data" with its count instead of a share.

#### Scenario: A deck with misses
- **WHEN** a deck has 20 counted reviews in the last 30 days, 4 of them rated Again
- **THEN** its recall reads "80%" with "(20 reviews)"

#### Scenario: Too few reviews
- **WHEN** a deck has 6 counted reviews in the last 30 days
- **THEN** it reads "not enough data" with "(6 reviews)"

#### Scenario: Retried card
- **WHEN** a card is rated Again and then, retried in the same session, rated Good
- **THEN** that counts as two reviews, one missed and one recalled

### Requirement: Study history follows counted reviews and deck rules
The Study history figures SHALL use counted reviews (superseded entries excluded) and the same deck selection and deck-state rules as the forecast: an empty selection covers active decks only, a selected deck includes its subdecks in the same state, and archived decks are left out.

#### Scenario: Superseded entry
- **WHEN** a review rated Good was upgraded to Easy
- **THEN** the heatmap, streaks and recall by deck count it once, rated Easy

#### Scenario: Archived deck
- **WHEN** an archived deck has reviews and the selection is empty or names that deck
- **THEN** none of its reviews appear in the heatmap, streaks or recall by deck

### Requirement: Constant study history panel size
The Study history panel SHALL keep the same size whatever the data, selection or theme: the same month blocks, each a fixed 7 rows tall with a size that depends only on the panel's width and the month's calendar, one streak line and a fixed-height deck list that scrolls when long. While loading it SHALL show the same month blocks with the same footprint. Its heatmap steps SHALL be distinguishable from each other and from the panel background in light and dark themes.

#### Scenario: Loading and loaded
- **WHEN** the panel loads, then shows a selection with many decks, then one with none
- **THEN** the month blocks and the deck list area keep the same size in each state

### Requirement: Forecast calendar uses the panel width
The forecast calendar grid SHALL span the Forecast panel's content width, its 7 day columns sharing that width equally, without making the Study screen scroll horizontally at a 1280×800 window. "Next due →", the day detail area and keyboard navigation SHALL behave as before.

#### Scenario: Wide panel
- **WHEN** the Study screen is shown in a 1280×800 window
- **THEN** the forecast grid is as wide as the Forecast panel's content area and the screen has no horizontal scroll

#### Scenario: Next due and day detail unchanged
- **WHEN** the user presses "Next due →" and then selects another day
- **THEN** the calendar jumps to and selects the next day with cards due, and the day detail shows each selected day in the same fixed-height area as before

### Requirement: Heatmap scales to the panel width
The study history month blocks SHALL size their square cells from the Study history panel's content width, between a minimum and a maximum size, so that the blocks fit within the panel. At a 1280×800 window the 6 blocks SHALL fit in one row within the panel, with square cells and no horizontal scroll; only when they can't fit SHALL they wrap to further rows. Their size SHALL not depend on the data or on loading.

#### Scenario: Default window
- **WHEN** the Study history panel is shown in a 1280×800 window
- **THEN** the 6 month blocks sit within the panel's content width, every block is bordered, every cell is square, and the screen has no horizontal scroll

#### Scenario: Loading and loaded at the same width
- **WHEN** the panel loads and then shows its data
- **THEN** the month blocks have the same width and height in both states

### Requirement: Marker counts cover only marker-marked answers
The session summary's marker counts SHALL count each answer the marker marked, retries included, and SHALL NOT count multiple-choice answers, which are checked locally. Multiple-choice answers SHALL still count toward reviewed, recalled and missed. When no answer in the session was marked by the marker, the marker counts SHALL NOT be shown. A count that is zero SHALL be left out of the marker counts.

#### Scenario: Multiple-choice answers are not marker counts
- **WHEN** a session ends with 2 free-text answers the marker marked, 1 correct and 1 wrong, and 1 multiple-choice answer chosen correctly
- **THEN** the summary shows "Marker: 1 correct · 1 wrong", does not count the multiple-choice answer there, and counts it as recalled

#### Scenario: Only multiple-choice cards
- **WHEN** a session of only multiple-choice cards ends
- **THEN** no marker counts are shown, and recalled and missed still cover every card

#### Scenario: Marker counts after a retry
- **WHEN** a free-text card is marked wrong, retried and then marked correct by the marker
- **THEN** the marker counts include both answers, 1 wrong and 1 correct, while the card counts once as missed

#### Scenario: Zero counts are left out
- **WHEN** a session ends whose marker-marked answers were 2 correct and 1 wrong, none unsure
- **THEN** the marker counts read "2 correct · 1 wrong", with no "0 unsure"

### Requirement: Study history month blocks
The study history heatmap SHALL be grouped into one block per month, oldest first, laid out in a row. Each block SHALL show the month's name above a calendar-shaped grid of week columns and 7 Monday-first weekday rows, one cell per day of that month, inside a thin rounded border. Cells before the 1st and after the month's last day SHALL be blank.

#### Scenario: Six labelled blocks
- **WHEN** today is Monday 23 November 2026
- **THEN** the heatmap shows 6 bordered blocks labelled Jun, Jul, Aug, Sep, Oct and Nov, in that order

#### Scenario: Monday-first block
- **WHEN** the heatmap shows June 2026, whose 1st is a Monday, and November 2026, whose 1st is a Sunday
- **THEN** June 1 is in the first row of June's first week column, and November 1 is in the last row of November's first week column, with the six cells above it blank

### Requirement: Keyboard study history heatmap
Once loaded, the study history heatmap SHALL be a single Tab stop, on today's cell until another day has had focus. With a day focused, the arrows SHALL move the way they point on screen, where weeks are columns and weekdays are rows: ← and → SHALL focus the same weekday a week earlier and later, ↑ and ↓ the previous and next day, Home the first day shown and End today; moves SHALL stop at those ends. The focused day SHALL show a visible focus ring.

#### Scenario: Arrow to the previous day
- **WHEN** the user Tabs into the heatmap (today, Monday 23 November, has focus) and presses ↑
- **THEN** Sunday 22 November, the bottom cell of the previous column, has focus with a visible ring, and the detail line reads its date and review count, such as "Sun 22 Nov: 3 reviews"

#### Scenario: Arrow to the previous week
- **WHEN** today, Monday 23 November, has focus and the user presses ←
- **THEN** Monday 16 November, the cell to its left, has focus and the detail line reads its date and review count

#### Scenario: Weeks and ends
- **WHEN** a day has focus and the user presses →, then End, then Home
- **THEN** focus moves to the same weekday a week later (or stops on today), then to today, then to the first day shown

#### Scenario: One Tab stop
- **WHEN** a day in the heatmap has focus and the user presses Tab
- **THEN** focus leaves the heatmap for the next control after it

### Requirement: Study history day detail line
A detail line under the heatmap SHALL show, as text, the date and review count of the day last focused or clicked, and SHALL keep its height when no day has been focused. That day SHALL be highlighted with the same ring as keyboard focus, whether it was chosen with the keyboard or the mouse, and only that day. Hovering a day SHALL still show its tooltip.

#### Scenario: Click a day
- **WHEN** the user clicks the cell for 3 August, which has 3 reviews
- **THEN** the detail line reads its date and "3 reviews", and that cell is highlighted

#### Scenario: Click another day
- **WHEN** the user then clicks 10 September
- **THEN** 10 September is highlighted and 3 August no longer is

#### Scenario: Detail line keeps its height
- **WHEN** the panel is shown before and after a day is focused
- **THEN** the detail line takes the same height in both states

### Requirement: Recall by deck list scrolls from the keyboard
When the Recall by deck list holds more decks than its fixed-height box shows, the list SHALL be a Tab stop so it can be scrolled with the arrow keys; otherwise it SHALL not be a Tab stop.

#### Scenario: Long list
- **WHEN** the selection has reviews in 9 decks over 30 days
- **THEN** the Recall by deck list can be focused with Tab and scrolled with ↓

#### Scenario: Short list
- **WHEN** the selection has reviews in 2 decks
- **THEN** Tab does not stop on the Recall by deck list

### Requirement: Suspended and buried cards in statistics
The due counts, the forecast calendar and the next-due date SHALL leave suspended cards out, and SHALL count a buried card from the local day its burial ends (or its due day, if later), as defined in **Suspended and buried cards in queues and counts**. Maturity SHALL keep suspended and buried cards (see **Mature cards**).

#### Scenario: Suspended card left out of due counts and the calendar
- **WHEN** one of two cards due today is suspended
- **THEN** the due count and today's calendar count are 1

#### Scenario: Buried card on the calendar
- **WHEN** a card due today is buried
- **THEN** it counts on tomorrow in the calendar, not today

### Requirement: Workload estimate
The system SHALL estimate reviews a day for a deck selection at each of 1–7 desired retentions from 0.70 to 0.97: for each ready, unsuspended Review-state card, one review per its interval in days (at least 1) at that retention for its stability, summed, plus the new cards the daily new-card limits would admit in a day. Higher retention SHALL never give a lower estimate. A request outside those bounds SHALL be refused.

#### Scenario: Estimate grows with retention
- **WHEN** the selection has Review-state cards of stability 10 and 100 days and no new cards
- **THEN** the estimate is 1/16 + 1/164 a day at 0.85, 1/10 + 1/100 at 0.90 and 1/5 + 1/46 at 0.95, each higher than the one before

#### Scenario: No review history
- **WHEN** the selection has no card in the Review state and no new cards
- **THEN** the estimate is 0 reviews a day at every retention

#### Scenario: New cards at the limit
- **WHEN** the selected deck has 50 new cards waiting and a new-card limit of 30 a day
- **THEN** each estimate includes 30 new cards a day

#### Scenario: Suspended cards left out
- **WHEN** a Review-state card is suspended
- **THEN** it adds nothing to the estimate

#### Scenario: Out-of-range retention refused
- **WHEN** an estimate is asked for at 0.5, or at no retention at all
- **THEN** it is refused

### Requirement: Workload estimate beside desired retention
Settings SHALL show, under Desired retention, a line with the estimate for every active deck at the typed retention and 5 points either side (within 70–97%), saying it is a rough estimate, e.g. "About 42 reviews/day at 90% · 30 at 85% · 70 at 95% (rough estimate)". A deck's Study options SHALL show it for that deck at the retention the form would save. The line SHALL be the field's description, follow a valid typed value and be fetched again after saving.

#### Scenario: Line under the Settings field
- **WHEN** Settings opens with desired retention 90%
- **THEN** a line under the field gives the estimate at 90%, 85% and 95%, says it is rough, and is the field's accessible description

#### Scenario: Not enough history
- **WHEN** no card in any active deck is in the Review state
- **THEN** the line says 0 reviews/day and that there isn't enough review history yet

#### Scenario: Follows the typed value
- **WHEN** the user types 80 into Desired retention
- **THEN** the line gives the estimate at 80%, 75% and 85%

#### Scenario: Refreshed after saving
- **WHEN** a Settings save succeeds
- **THEN** the estimate is fetched again

#### Scenario: Deck Study options
- **WHEN** a deck's Study options open with its retention inherited at 90%
- **THEN** a line under the Desired retention row gives that deck's estimate at 90%, 85% and 95% and is the row's description
