## ADDED Requirements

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
- **WHEN** Save settings succeeds
- **THEN** the estimate is fetched again

#### Scenario: Deck Study options
- **WHEN** a deck's Study options open with its retention inherited at 90%
- **THEN** a line under the Desired retention row gives that deck's estimate at 90%, 85% and 95% and is the row's description
