## ADDED Requirements

### Requirement: Missing deck shown once for drafts
With no deck chosen, Keep and Keep all SHALL be disabled for drafts made from notes and "Choose a deck" SHALL show once beside Keep all. No draft SHALL repeat it; each draft SHALL show only its own reasons.

#### Scenario: No deck chosen
- **WHEN** drafts are shown and no deck is chosen
- **THEN** Keep and Keep all are disabled and "Choose a deck" shows once beside Keep all, with no draft repeating it

### Requirement: Undo Discard all
After Discard all, the list area SHALL show "Discarded N · Undo". Undo SHALL restore the discarded drafts exactly, edits included. The offer SHALL go away on the next action: Generate, editing the notes or changing the type.

#### Scenario: Undo restores edited drafts
- **WHEN** the user edits a draft, presses Discard all, then Undo
- **THEN** every discarded draft is back with its edits, and nothing was saved

#### Scenario: Undo goes away on the next action
- **WHEN** the user presses Discard all and then edits the notes or presses Generate
- **THEN** the Undo offer is no longer shown
