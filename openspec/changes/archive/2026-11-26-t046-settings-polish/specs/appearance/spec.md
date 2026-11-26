## ADDED Requirements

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
