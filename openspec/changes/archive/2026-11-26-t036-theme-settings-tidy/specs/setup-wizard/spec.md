## ADDED Requirements

### Requirement: Appearance section in Settings only
The Settings page SHALL include an Appearance section holding the theme control (see appearance). The first-run setup wizard SHALL NOT include an Appearance section or step.

#### Scenario: Settings has Appearance
- **WHEN** the user opens the Settings page after setup
- **THEN** an Appearance section with the Light, Dark and System choices is shown

#### Scenario: Wizard has no Appearance
- **WHEN** the first-run setup wizard is shown, at any step
- **THEN** no Appearance section and no theme choices are shown

### Requirement: Marker configuration is shown in Settings, not the sidebar
The main app sidebar SHALL NOT show the configured marker (such as "Marker: Jev …" or "Laya … (local)"). The marker configuration SHALL remain visible and editable on the Settings page. When the marker status check reports an error, the sidebar SHALL show a short "Marker unreachable" warning in the error colour; otherwise it SHALL show nothing about the marker.

#### Scenario: Sidebar has no marker line
- **GIVEN** setup is complete with any marker, and the marker is reachable
- **WHEN** the main app is shown
- **THEN** the sidebar shows only the app name and navigation items, with no "Marker:" line

#### Scenario: Marker reachable
- **GIVEN** setup is complete and the marker status check reports no error
- **WHEN** the main app is shown
- **THEN** the sidebar shows no marker line

#### Scenario: Marker unreachable
- **GIVEN** setup is complete and the marker status check reports an error
- **WHEN** the main app is shown
- **THEN** the sidebar shows a red "Marker unreachable" line and no "Marker:" configuration line
