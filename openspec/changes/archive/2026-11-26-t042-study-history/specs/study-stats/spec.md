## ADDED Requirements

### Requirement: Study history heatmap
The Study screen's deck view SHALL show a Study history panel directly under the forecast calendar, with a heatmap of one cell per local date for the last 26 weeks, Monday-first, ending with the current week. Days after today SHALL be blank. Each day SHALL be shaded by its counted reviews relative to the busiest day shown, in 4 steps plus empty. Hovering a day SHALL show its date and review count. Local dates SHALL use the forecast's time zone handling.

#### Scenario: Months of reviews
- **WHEN** the user has reviewed cards on various days over the last several months
- **THEN** the heatmap shows one cell for each local day of the last 26 weeks, shaded by that day's review count, and hovering a day with 5 reviews on Monday 23 November shows "Mon 23 Nov: 5 reviews"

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
The Study history panel SHALL keep the same size whatever the data, selection or theme: a fixed heatmap grid, one streak line and a fixed-height deck list that scrolls when long. While loading it SHALL keep the same footprint. Its heatmap steps SHALL be distinguishable from each other and from the panel background in light and dark themes.

#### Scenario: Loading and loaded
- **WHEN** the panel loads, then shows a selection with many decks, then one with none
- **THEN** the heatmap grid and the deck list area keep the same size in each state

## MODIFIED Requirements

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
