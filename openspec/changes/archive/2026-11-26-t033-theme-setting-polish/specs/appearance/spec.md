## ADDED Requirements

### Requirement: Main process keeps a validated copy of the theme choice
The main process SHALL keep its copy of the theme choice, used for the native window background, under the namespaced setting `appearance.theme`. When that setting is absent but a choice saved under the legacy `theme` setting exists, the legacy choice SHALL be used. A theme value other than light, dark or system SHALL be rejected and nothing SHALL be stored. Each time the main window loads, the renderer SHALL send its saved choice to the main process once.

#### Scenario: Choice is stored under the namespaced setting
- **GIVEN** the main process receives the theme choice Dark
- **WHEN** it stores the choice
- **THEN** the setting `appearance.theme` is `dark`

#### Scenario: Invalid choice is rejected
- **GIVEN** no theme setting is stored
- **WHEN** the main process receives a theme choice that is not light, dark or system
- **THEN** the request is rejected and no theme setting is stored

#### Scenario: Legacy saved choice is kept
- **GIVEN** only the legacy `theme` setting exists, with the value Dark, and the OS prefers light
- **WHEN** the window background is resolved
- **THEN** the native window background is dark

#### Scenario: Namespaced setting wins over the legacy one
- **GIVEN** the legacy `theme` setting is Dark and `appearance.theme` is Light
- **WHEN** the window background is resolved
- **THEN** the native window background is light

#### Scenario: Saved choice is sent once when the window loads
- **GIVEN** the renderer has a saved theme choice the main process has not received
- **WHEN** the main window loads
- **THEN** the renderer sends that choice to the main process exactly once for that load
