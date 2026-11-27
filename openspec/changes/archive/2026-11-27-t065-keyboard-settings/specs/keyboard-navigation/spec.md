# Spec Delta

## ADDED Requirements

### Requirement: Setup wizard step change moves focus to the step heading
In the first-run setup wizard, after Back or Next changes the step, keyboard focus SHALL move to the new step's heading. The heading SHALL count as nothing in particular having focus, and Tab from it SHALL reach the step's first control.

#### Scenario: Next with Enter
- **WHEN** the wizard is on step 1 and the user focuses Next and presses Enter
- **THEN** step 2 is shown and its heading has focus

#### Scenario: Back with Enter
- **WHEN** the wizard is on step 2 and the user focuses Back and presses Enter
- **THEN** step 1 is shown and its heading has focus

### Requirement: Setup wizard keeps Tab inside
The setup wizard SHALL keep Tab and Shift+Tab within its own content: Shift+Tab with focus on the step heading or the wizard's first control SHALL move focus to its last control, and Tab on its last control SHALL move focus to its first control.

#### Scenario: Shift+Tab from the step heading
- **WHEN** step 2's heading has focus after Next and the user presses Shift+Tab
- **THEN** focus is on a control inside the wizard

#### Scenario: Tab from the last control
- **WHEN** the wizard's last control has focus and the user presses Tab
- **THEN** focus moves to the wizard's first control

### Requirement: Settings controls follow the visual Tab order
On the Settings page, Tab SHALL reach every field, checkbox, segmented bar and button exactly once, in the order they appear on screen, from the theme bar to Save settings. Each segmented bar SHALL be one Tab stop. Each control reached SHALL show a visible keyboard focus indicator in both light and dark themes.

#### Scenario: Tab from the first field to Save
- **WHEN** the theme bar has focus on Settings and the user presses Tab repeatedly until Save settings has focus
- **THEN** the theme bar, the marker bar, the marker fields, the shared-settings checkbox, each agent field, the concurrency and multiple-choice fields, Test connections and Save settings are each reached once in that order, each with a visible focus ring

### Requirement: Settings actions keep focus while working
Test connections, Save settings and the wizard's Finish SHALL keep keyboard focus while their work runs and after it ends. While working they SHALL be marked unavailable and ignore further presses. Their outcome SHALL be announced without moving focus.

#### Scenario: Test connections from the keyboard
- **WHEN** the user focuses Test connections and presses Enter
- **THEN** the outcome is announced as a status and focus stays on Test connections

#### Scenario: Save from the keyboard
- **WHEN** the user focuses Save settings on Settings and presses Enter
- **THEN** "Settings saved." is announced as a status and focus stays on Save settings

### Requirement: Calibration focus follows its phases
Every Calibration control SHALL be reachable with Tab. Run calibration and Accept thresholds SHALL keep focus while working, with a status announcing that calibration is running and then its outcome. A result appearing while focus is on Run calibration or nothing in particular SHALL move focus to the Result heading. Accept thresholds or Discard SHALL move focus to the Run calibration (or Recalibrate) button. Opening the screen with nothing focused SHALL focus its heading.

#### Scenario: Run from the keyboard
- **WHEN** the user focuses Run calibration, presses Enter, and the run finishes
- **THEN** the Result heading has focus and Tab reaches Accept thresholds and Discard

#### Scenario: Discard
- **WHEN** a result is shown and the user activates Discard with Enter
- **THEN** the result is gone and focus is on the Run calibration button

#### Scenario: Accept
- **WHEN** a result is shown and the user activates Accept thresholds with Enter
- **THEN** the thresholds are saved, "Thresholds accepted." is announced and focus is on the Recalibrate button

### Requirement: Settings keys in the shortcuts help
The shortcuts help SHALL list the Settings keys under "Settings": the arrow keys that choose an option in the theme and marker bars.

#### Scenario: Help lists the Settings keys
- **WHEN** the user opens the shortcuts help
- **THEN** a "Settings" group lists the arrow keys for the theme and marker bars
