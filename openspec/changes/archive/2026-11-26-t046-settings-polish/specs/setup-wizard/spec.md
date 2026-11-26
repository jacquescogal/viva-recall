## ADDED Requirements

### Requirement: Settings text size matches other screens
The Settings page and setup wizard SHALL use the app's shared text sizes: radio and
checkbox option labels SHALL use the same size as option labels on other screens,
and paragraph text the same body size.

#### Scenario: Marker radio labels
- **WHEN** Settings shows the Jev / Laya marker radios
- **THEN** their labels are the same size as the Write cards "Write / From notes" labels

#### Scenario: Shared agent settings checkbox
- **WHEN** Settings shows "Use the same settings for all agents"
- **THEN** its label is the same size as other screens' inline option labels
