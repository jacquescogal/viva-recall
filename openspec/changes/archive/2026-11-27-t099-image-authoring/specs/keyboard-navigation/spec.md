## MODIFIED Requirements

### Requirement: Write cards Tab order
On Write cards, Tab SHALL reach every control of the form once, in visual order: the source bar, the deck picker, the card type bar, Question or Passage, the answer, option or Extra controls, the reverse card checkbox (Free text), Insert image…, Preview, Tags, Submit and End session. Each segmented bar SHALL be one stop.

#### Scenario: Tab through a free-text card
- **WHEN** the user Tabs through the Write form for a free-text card
- **THEN** each control is reached once, in visual order

#### Scenario: Tab through a multiple-choice card
- **WHEN** the user Tabs through the Write form for a multiple-choice card
- **THEN** focus reaches Question, each option row's field and its Remove, Add option, Generate, Insert image…, Preview, Tags and Submit once, in that order

#### Scenario: Tab through a cloze card
- **WHEN** the user Tabs through the Write form for a cloze card
- **THEN** focus reaches the card type bar, Passage, Extra, Insert image…, Preview, Tags and Submit once, in that order

## ADDED Requirements

### Requirement: Image controls by keyboard
Insert image… and Preview SHALL be buttons reached by Tab, named by their text, and pressed with Enter or Space; Preview SHALL report whether it is on (pressed). After Insert image… inserts or is cancelled, focus SHALL be in the field the image went to, or back on the button when nothing was inserted. Pasting an image SHALL use the system paste key (Ctrl/⌘+V) in the field.

#### Scenario: Preview toggled from the keyboard
- **WHEN** the user Tabs to Preview and presses Enter twice
- **THEN** the preview is shown and then hidden, the button reports pressed then not pressed, and focus stays on it

#### Scenario: Cancelled dialog keeps focus
- **WHEN** the user presses Enter on Insert image… and cancels the dialog
- **THEN** focus is back on Insert image… and no text changed

### Requirement: Image paste key in the shortcuts help
The shortcuts help SHALL list Ctrl/⌘+V for pasting an image at the caret under Write cards and under Card page.

#### Scenario: Help lists the image paste key
- **WHEN** the user opens the shortcuts help
- **THEN** the Write cards and Card page groups each list Ctrl/⌘+V for pasting an image

### Requirement: Keyboard walkthrough inserts and previews an image
The e2e keyboard-only walkthrough SHALL include a step that, on Write cards with keys alone, inserts an image with Insert image… (the dialog stubbed to pick the fixture image), checks focus is back in the field holding the reference, turns Preview on and checks the image is drawn, and the walkthrough SHALL stay green.

#### Scenario: Image step in the walkthrough
- **WHEN** the keyboard walkthrough runs in Light and in Dark
- **THEN** its image step inserts the fixture image into the cloze Extra, the preview shows it loaded, no mouse event reaches the window and the run passes
