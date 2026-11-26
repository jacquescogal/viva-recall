## ADDED Requirements

### Requirement: Native window background follows the theme
The app window SHALL be created with a background colour matching the theme the user last chose: dark for Dark, light for Light, and the OS colour scheme's for System. The background SHALL be set before the page paints and SHALL follow later theme changes, including OS scheme changes under System.

#### Scenario: Dark window background at startup
- **GIVEN** the saved theme is Dark and the OS prefers light
- **WHEN** the app starts
- **THEN** the native window background is dark before the page paints

#### Scenario: System follows the OS at startup
- **GIVEN** the saved theme is System and the OS prefers dark
- **WHEN** the app starts
- **THEN** the native window background is dark

#### Scenario: Changing theme updates the window background
- **GIVEN** the app is open with Dark chosen
- **WHEN** the user picks Light
- **THEN** the native window background becomes light and the next start uses a light background

#### Scenario: No saved choice yet
- **GIVEN** no theme choice has reached the main process yet
- **WHEN** the app starts
- **THEN** the native window background follows the OS colour scheme

### Requirement: System hint names the OS theme
While the theme choice is System, the theme control SHALL show a hint naming the theme the OS currently gives, capitalised as "Following OS: Dark" or "Following OS: Light".

#### Scenario: OS prefers dark
- **GIVEN** the theme choice is System and the OS prefers dark
- **WHEN** the theme control is shown
- **THEN** the hint reads "Following OS: Dark"

#### Scenario: OS prefers light
- **GIVEN** the theme choice is System and the OS prefers light
- **WHEN** the theme control is shown
- **THEN** the hint reads "Following OS: Light"
