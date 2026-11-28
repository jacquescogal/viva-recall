# Spec Delta

## ADDED Requirements

### Requirement: New-card limit from an exam plan
Applying a deck's exam plan SHALL set the deck's new-card override to the plan's suggestion with the same checks as any override, keeping its review override as it was. The study queue SHALL then use it like any other override.

#### Scenario: Plan applied to a deck with a review override
- **WHEN** "Bio" has a review override of 100 and its exam plan suggesting 12 new cards a day is applied
- **THEN** Bio's new-card override is 12 and its review override is still 100

#### Scenario: Queue uses the applied limit
- **WHEN** "Bio" has 100 due new cards, nothing reviewed today, and a plan suggesting 10 is applied
- **THEN** the next study queue for Bio admits 10 new cards and holds back 90
