# appearance Specification

## Purpose

Lets the user choose whether the app uses a light or dark colour theme, or follows the operating system, and keeps that choice across restarts.

## Requirements

### Requirement: Theme defaults to following the OS
The app SHALL offer three theme choices: Light, Dark and System. When the user has never picked a theme, or the saved value is missing or unrecognised, the choice SHALL be System. Under System the app's colours SHALL follow the operating system's light or dark colour scheme, including when the OS scheme changes while the app is open.

#### Scenario: Fresh install follows the OS
- **GIVEN** a fresh install with no saved theme choice
- **WHEN** the app opens
- **THEN** the theme choice is System and the app uses dark colours if the OS prefers dark, light colours otherwise

#### Scenario: OS scheme changes while on System
- **GIVEN** the theme choice is System
- **WHEN** the OS colour scheme changes from light to dark
- **THEN** the app switches to dark colours without a restart

#### Scenario: Unrecognised saved value
- **GIVEN** the saved theme value is not one of light, dark or system
- **WHEN** the app opens
- **THEN** the theme choice is treated as System

### Requirement: Explicit choice overrides the OS
When the user picks Light or Dark, the app SHALL use that colour theme whatever the OS colour scheme is. The change SHALL take effect immediately, without a reload or restart.

#### Scenario: Light while the OS is dark
- **GIVEN** the OS prefers dark and the app is showing dark colours
- **WHEN** the user picks Light
- **THEN** the app switches to light colours immediately

#### Scenario: Dark while the OS is light
- **GIVEN** the OS prefers light
- **WHEN** the user picks Dark
- **THEN** the app switches to dark colours immediately

#### Scenario: Back to System
- **GIVEN** the user had picked Light while the OS prefers dark
- **WHEN** the user picks System
- **THEN** the app switches back to dark colours to match the OS

### Requirement: Theme choice persists across restarts
The app SHALL remember the user's theme choice on this machine and use it the next time it opens. A remembered Light or Dark choice SHALL be in effect before the app's first paint, so the window never briefly shows the other theme's colours.

#### Scenario: Dark is remembered with no light flash
- **GIVEN** the user picked Dark
- **WHEN** the app restarts while the OS prefers light
- **THEN** the app opens in dark colours and no light-coloured page is painted first

#### Scenario: System is remembered
- **GIVEN** the user picked Light and then System
- **WHEN** the app restarts
- **THEN** the theme choice is System and follows the OS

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

### Requirement: Selects match the app's inputs
Every dropdown select SHALL use the same border, corner radius, padding, text and
background colours as the app's text inputs, taken from the theme colour tokens,
and SHALL show a custom chevron drawn in a theme colour instead of the
platform's native dropdown arrow, in both light and dark themes.

#### Scenario: Select in the light theme
- **WHEN** the light theme is active and a screen shows a select (e.g. Settings "Preset")
- **THEN** the select has the inputs' border, radius, padding and background, and a chevron in the muted text colour

#### Scenario: Select in the dark theme
- **WHEN** the dark theme is active and a screen shows a select
- **THEN** the select uses the dark token colours for border, background, text and chevron, with no light-themed native arrow

### Requirement: Focus rings follow radio and segmented shapes
When a radio button or a segmented option is focused from the keyboard, its focus
ring SHALL follow the control's shape (round for a radio, rounded rectangle for a
segmented option) and SHALL use a colour with at least 3:1 contrast against the
surrounding background in both themes. A pointer click alone SHALL NOT draw the ring.

#### Scenario: Keyboard focus on a radio
- **WHEN** the user tabs to a radio button (e.g. Write cards "Free text")
- **THEN** a round accent-coloured ring is drawn around the radio, offset from it

#### Scenario: Keyboard focus on a segmented option
- **WHEN** the user tabs to the theme control on Settings
- **THEN** the focused option shows a rounded accent ring following its rounded corners

#### Scenario: Pointer click on a radio
- **WHEN** the user clicks a radio with the mouse
- **THEN** no focus ring is drawn

#### Scenario: Other screens keep their layout
- **WHEN** any screen other than Settings is shown
- **THEN** its layout is unchanged apart from select and focus-ring styling

### Requirement: Forced-colours mode keeps native radios and selects
When the operating system forces colours (e.g. Windows high contrast), radios and
selects SHALL be drawn by the platform so a checked radio stays distinguishable from
an unchecked one and selects keep their arrow, and keyboard focus rings SHALL use a
system highlight colour.

#### Scenario: High-contrast mode
- **WHEN** forced colours are active and Settings shows the marker radios and a select
- **THEN** the radios and the select use native drawing rather than the app's custom dot and caret

### Requirement: Segmented options keep their full click area
Each option of a segmented control (e.g. the theme control) SHALL be clickable across
its whole visible area.

#### Scenario: Theme option hit area
- **WHEN** Settings shows the Light / Dark / System control
- **THEN** each option's radio input covers the whole option
