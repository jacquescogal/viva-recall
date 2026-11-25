## ADDED Requirements

### Requirement: Long deck paths shortened
Deck nesting depth SHALL stay unlimited. Wherever a deck path is displayed, a path of more than 3 levels SHALL be shown as "… / " followed by its last 3 levels joined by " / "; a path of 3 levels or fewer SHALL be shown unchanged. Where the shortened path is shown in an on-screen element (not a flash message), the full path SHALL be available as that element's tooltip. Searching and matching SHALL keep using the full path.

#### Scenario: Deep path shortened
- **WHEN** deck "D" is at "A / B / C / D"
- **THEN** it is displayed as "… / B / C / D"

#### Scenario: Three levels unchanged
- **WHEN** deck "C" is at "A / B / C"
- **THEN** it is displayed as "A / B / C"

#### Scenario: Deep deck in the Library and on the card page
- **WHEN** a card is in deck "D" at "A / B / C / D" and its Library row and card page are shown
- **THEN** each shows "… / B / C / D", with "A / B / C / D" as the tooltip

#### Scenario: Deep deck in exam results
- **WHEN** an exam was taken on deck "D" at "A / B / C / D"
- **THEN** the exam's results list its decks as "… / B / C / D", with the full path as the tooltip

## MODIFIED Requirements

### Requirement: Decks shown by full path
When the search box has text, the picker SHALL list matching decks each labelled with its path, matching against the full path. A chosen deck SHALL be labelled with its path in the single-select button and in multi-select chips. Each of these labels SHALL be shortened as in "Long deck paths shortened" and SHALL show the full path as its tooltip.

#### Scenario: Search by path or name
- **WHEN** "A" contains "B" and the user types "a / b" or "b" in the picker's search box
- **THEN** "B" is listed, shown as "A / B"

#### Scenario: Chosen subdeck label
- **WHEN** the user chooses "B" under "A" in a multi-select picker
- **THEN** its chip reads "A / B"

#### Scenario: Deep chosen deck label
- **WHEN** the user chooses deck "D" at "A / B / C / D" in a multi-select picker
- **THEN** its chip reads "… / B / C / D" and hovering it shows "A / B / C / D"

#### Scenario: Deep deck found by full path
- **WHEN** deck "D" is at "A / B / C / D" and the user types "a / b / c" in the picker's search box
- **THEN** "D" is listed, labelled "… / B / C / D"

### Requirement: Forecast breakdown shows deck paths
The forecast calendar's per-day breakdown SHALL label each deck with its path, shortened as in "Long deck paths shortened", with the full path as the tooltip.

#### Scenario: Subdeck in the breakdown
- **WHEN** a day's due cards include cards in subdeck B of deck A
- **THEN** the breakdown row reads "A / B"

#### Scenario: Deep deck in the breakdown
- **WHEN** a day's due cards include cards in deck "D" at "A / B / C / D"
- **THEN** the breakdown names it "… / B / C / D", with "A / B / C / D" as the tooltip
