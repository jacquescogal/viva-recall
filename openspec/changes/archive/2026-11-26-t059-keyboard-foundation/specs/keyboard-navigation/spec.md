# Spec Delta

## ADDED Requirements

### Requirement: Section shortcuts
⌘+1…⌘+N on macOS, and Ctrl+1…Ctrl+N on other platforms, SHALL open the N sidebar sections in sidebar order, exactly as clicking that sidebar button would, including in the middle of a study session or exam (no confirmation). A number with no section, a held (auto-repeated) key and a key that is part of an IME composition SHALL do nothing. The shortcuts SHALL work only once setup is complete.

#### Scenario: Open Study from the Library
- **WHEN** the Library is shown, no text field has focus, and the user presses Ctrl+3 (⌘3 on macOS)
- **THEN** the Study screen opens and its Start session button has focus

#### Scenario: Shortcut numbers follow the sidebar
- **WHEN** the marker is Jev, so the sidebar has no Calibration item, and the user presses Ctrl+5 (⌘5 on macOS)
- **THEN** Settings opens

#### Scenario: Mid study session
- **WHEN** a study session or exam is in progress and the user presses a section shortcut
- **THEN** the app does exactly what clicking that sidebar button does, without asking for confirmation

#### Scenario: No section at that number
- **WHEN** the sidebar has six items and the user presses Ctrl+9 (⌘9 on macOS)
- **THEN** nothing happens

### Requirement: Global shortcuts are ignored while typing
Section shortcuts and `?` SHALL do nothing while a text field has focus: a text input, a textarea, a select, an editable text area or a combobox. The key SHALL reach the field as usual, so `?` is typed.

#### Scenario: Typing in the Question field
- **WHEN** the Write cards Question field has focus and the user types `?` or presses Ctrl+3 (⌘3 on macOS)
- **THEN** `?` is typed into the field (the section shortcut does nothing), no screen changes and no help opens

### Requirement: Shortcuts help
Pressing `?` while no text field has focus and no dialog is open SHALL open a Keyboard shortcuts dialog listing the app's keyboard shortcuts grouped by where they apply: first the shortcuts that work everywhere (including one entry per sidebar section with its key), then each screen's shortcuts.

#### Scenario: Open the help
- **WHEN** the user presses `?` outside a text field
- **THEN** the Keyboard shortcuts dialog opens with focus inside it, listing the section shortcuts and each screen's shortcuts

#### Scenario: Close the help
- **WHEN** the Keyboard shortcuts dialog is open and the user presses Esc
- **THEN** the dialog closes and focus returns to the element that had focus before it opened

### Requirement: Dialogs keep keyboard focus
A modal dialog SHALL be announced as a labelled modal dialog, move focus to its first control when it opens, keep Tab and Shift+Tab within its controls (wrapping at either end), close on Esc, and return focus to the element focused before it opened. While a dialog is open, section shortcuts and every screen's keyboard shortcuts SHALL be suspended.

#### Scenario: Tab stays inside
- **WHEN** a dialog is open and focus is on its last control and the user presses Tab
- **THEN** focus moves to the dialog's first control; Shift+Tab from the first control moves to the last

#### Scenario: Esc only closes the dialog
- **WHEN** the shortcuts help is open over the Write cards screen after a card was written, and the user presses Esc
- **THEN** the dialog closes and the writing session does not end

#### Scenario: No section change behind a dialog
- **WHEN** a dialog is open and the user presses a section shortcut
- **THEN** the screen behind the dialog does not change

### Requirement: Focus moves to the new screen
After any change of section or screen, keyboard focus SHALL move to the new screen's main heading, or to the main area while the screen is still loading and then to its heading once it appears, unless focus has moved on by then. When the new screen moves focus to its own default control (Start session on Study, the Question field on Write cards, the reply box on the dispute screen), that control SHALL keep focus. Opening the app SHALL not move focus.

#### Scenario: Section change from the sidebar
- **WHEN** the user focuses the Settings sidebar button and presses Enter
- **THEN** the Settings screen is shown and its heading has focus

#### Scenario: Screen with a default control
- **WHEN** the user opens Write cards from the sidebar with the keyboard
- **THEN** the Question field has focus, not the heading

#### Scenario: Screen that loads first
- **WHEN** the user opens a card's page from the Library and the page shows its heading after loading
- **THEN** the card's heading has focus once it is shown

### Requirement: Current section is marked
The sidebar button of the section being shown SHALL be marked as the current page for assistive technology, and every sidebar button SHALL name its section shortcut in its tooltip.

#### Scenario: After switching section
- **WHEN** the user switches to Study
- **THEN** the Study sidebar button is marked as the current page, no other sidebar button is, and its tooltip reads "Study (Ctrl+3)" (or "Study (⌘3)" on macOS)
