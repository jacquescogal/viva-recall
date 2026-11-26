## ADDED Requirements

### Requirement: Theme control on the Settings page
The Settings page SHALL have an Appearance section with the theme control, showing which of Light, Dark and System is chosen. Picking a choice SHALL apply it immediately, save it for the next start, and send it to the main process exactly once per pick, without pressing Save settings. The control SHALL be usable with the keyboard alone: reachable with Tab, changed with the arrow keys, with visible focus.

#### Scenario: Control shows the current choice
- **GIVEN** the saved theme choice is Dark
- **WHEN** the user opens the Settings page
- **THEN** its Appearance section's theme control shows Dark as selected and exposes it as the checked option to assistive technology

#### Scenario: Picking applies, persists and is sent once
- **GIVEN** the Settings page is open with System chosen
- **WHEN** the user picks Light
- **THEN** the app switches to light colours immediately, Light is used on the next start, and the main process receives Light exactly once

#### Scenario: Keyboard-only change
- **GIVEN** keyboard focus is on the theme control with System selected
- **WHEN** the user presses an arrow key
- **THEN** the selection moves to the neighbouring choice, that theme is applied immediately, and the focused option has a visible focus outline

### Requirement: No theme control in the sidebar or the setup wizard
The main app sidebar SHALL NOT show a theme control, and the first-run setup wizard SHALL NOT show one.

#### Scenario: Not in the sidebar
- **GIVEN** setup is complete
- **WHEN** the main app is shown on any screen
- **THEN** the sidebar shows no theme control

#### Scenario: Not in the first-run wizard
- **GIVEN** setup is not complete
- **WHEN** the first-run setup wizard is shown
- **THEN** no theme control is shown

## MODIFIED Requirements

### Requirement: Theme mirror wiring is covered by a component test
The project SHALL have renderer component tests, run under `npm test` with React StrictMode and a stubbed preload bridge, that check how often the theme choice is sent to the main process: the app sends the saved choice once when it loads, whichever screen is shown, and the theme control sends once per pick and nothing when it mounts.

#### Scenario: One send on mount under StrictMode
- **GIVEN** a saved theme choice of Dark
- **WHEN** the app mounts under React StrictMode
- **THEN** the preload bridge receives `appearance:setTheme` with `dark` exactly once

#### Scenario: One send per pick
- **GIVEN** the theme control is mounted under React StrictMode
- **WHEN** the user picks Light and then System
- **THEN** the preload bridge receives exactly one `appearance:setTheme` for each pick, with `light` and then `system`, and none when the control mounts

## REMOVED Requirements

### Requirement: Theme control at the sidebar bottom
**Reason**: User testing: the sidebar was too busy, and the theme is a set-and-forget preference.
**Migration**: The control is on the Settings page's Appearance section (see "Theme control on the Settings page").

### Requirement: System hint names the OS theme
**Reason**: User testing: the "Following OS: Dark/Light" hint added noise; under System the app's colours already show the OS theme.
**Migration**: None; System still follows the OS.
