## ADDED Requirements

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
A detail line under the heatmap SHALL show, as text, the date and review count of the day last focused or clicked, and SHALL keep its height when no day has been focused. Hovering a day SHALL still show its tooltip.

#### Scenario: Click a day
- **WHEN** the user clicks the cell for 3 August, which has 3 reviews
- **THEN** the detail line reads its date and "3 reviews"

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
