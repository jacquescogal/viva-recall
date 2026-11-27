## MODIFIED Requirements

### Requirement: Tag edits refresh card views
After tags are set, added or removed, the system SHALL tell open card views that cards changed, so lists and tag listings reload. An add or remove that changes no card's tags SHALL leave every card's last-updated time as it was and send no notice; cards whose tags do change SHALL have their last-updated time updated.

#### Scenario: Views told after a tag change
- **WHEN** tags are added to a card
- **THEN** a cards-changed notice is sent

#### Scenario: Nothing to change
- **GIVEN** a card already tagged `formula`
- **WHEN** `Formula` is added to it, or `absent` is removed from it
- **THEN** no cards-changed notice is sent and its last-updated time is unchanged

#### Scenario: Only changed cards touched
- **GIVEN** a card tagged `old` and an untagged card
- **WHEN** `old` is removed from both
- **THEN** only the first card's last-updated time changes
