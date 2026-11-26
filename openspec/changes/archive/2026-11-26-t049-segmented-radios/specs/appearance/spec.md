## ADDED Requirements

### Requirement: Radio groups are segmented bars
Every radio group in the app SHALL be shown as one segmented bar: its options joined
in a single bordered rectangle, with the selected option filled with the accent
colour and its text in the accent's contrasting text colour, in both light and dark
themes. This covers Write cards source and card type, the From-notes draft type, the
marker choice in setup and Settings, the deck delete choices, the card page's
Keep / Reset schedule and the theme control.

#### Scenario: Selected option filled with the accent
- **WHEN** Write cards shows the Free text / Multiple choice group with Free text selected, in the light or dark theme
- **THEN** both options sit in one bordered bar and the Free text option is filled with the accent colour

### Requirement: Radio groups are one tab stop with arrow keys
Each radio group SHALL be a single Tab stop, and the Left/Right and Up/Down arrow
keys SHALL move the selection to the neighbouring enabled option within the group.

#### Scenario: One tab stop with arrow keys
- **GIVEN** keyboard focus is just before the Setup marker group with Jev selected
- **WHEN** the user presses Tab and then the Right arrow
- **THEN** focus lands on the Jev option, the arrow selects Laya, and a further Tab leaves the group

### Requirement: Disabled radio options
A disabled option SHALL look visibly dimmed and SHALL NOT be selectable by click or
arrow key.

#### Scenario: Disabled option
- **WHEN** a group's options are disabled (e.g. the draft type while drafts are generating)
- **THEN** the options are dimmed and clicking one does not change the selection

### Requirement: Radio option labels are never clipped
Option labels SHALL never be clipped: long labels wrap within their option, and
groups of long labels stack vertically.

#### Scenario: Long labels are not clipped
- **WHEN** the deck delete dialog shows its two choices
- **THEN** each choice's full sentence is visible, wrapped if needed, with no clipped text

## RENAMED Requirements

- FROM: `### Requirement: Forced-colours mode keeps native radios and selects`
- TO: `### Requirement: Forced-colours mode keeps radio groups and selects usable`

## MODIFIED Requirements

### Requirement: Focus rings follow radio and segmented shapes
When a segmented option (any radio group's option) or a checkbox is focused from
the keyboard, its focus ring SHALL follow the control's shape (rounded rectangle
for a segmented option, the checkbox's square) and SHALL use a colour with at least
3:1 contrast against the surrounding background in both themes. A pointer click
alone SHALL NOT draw the ring.

#### Scenario: Keyboard focus on a radio
- **WHEN** the user tabs to a radio group (e.g. Write cards "Free text")
- **THEN** the focused option of the segmented bar shows a rounded accent ring following its corners, offset from it

#### Scenario: Keyboard focus on a segmented option
- **WHEN** the user tabs to the theme control on Settings
- **THEN** the focused option shows a rounded accent ring following its rounded corners

#### Scenario: Pointer click on a radio
- **WHEN** the user clicks a segmented option with the mouse
- **THEN** no focus ring is drawn

#### Scenario: Other screens keep their layout
- **WHEN** any screen other than Settings is shown
- **THEN** its layout is unchanged apart from select, radio-group and focus-ring styling

### Requirement: Segmented options keep their full click area
Each option of a segmented bar SHALL be clickable across its whole visible area.

#### Scenario: Theme option hit area
- **WHEN** Settings shows the Light / Dark / System control
- **THEN** each option's radio input covers the whole option

#### Scenario: Any group's hit area
- **WHEN** any screen shows a radio group
- **THEN** each option's radio input covers the whole option

### Requirement: Forced-colours mode keeps radio groups and selects usable
When the operating system forces colours (e.g. Windows high contrast), the selected
option of a radio group SHALL be drawn with the system highlight colours so it stays
distinguishable from unselected options, selects SHALL be drawn by the platform so
they keep their arrow, and keyboard focus rings SHALL use a system highlight colour.

#### Scenario: High-contrast mode
- **WHEN** forced colours are active and Settings shows the theme and marker groups and a select
- **THEN** the selected options are filled with the system highlight colour, unselected ones are not, and the select uses native drawing rather than the app's custom caret
