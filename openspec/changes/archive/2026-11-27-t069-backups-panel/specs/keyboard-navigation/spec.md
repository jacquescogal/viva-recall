## ADDED Requirements

### Requirement: Settings backups controls by keyboard
On Settings, Tab SHALL reach the keep-days field, Back up now, Restore from file…, Open backups folder and each backup's Restore… once, in that on-screen order, after Test connections and before Save settings. Back up now SHALL keep focus while it works and after; its outcome SHALL be announced without moving focus.

#### Scenario: Back up now from the keyboard
- **WHEN** the user focuses Back up now and presses Enter
- **THEN** the new backup is announced as a status and focus stays on Back up now

### Requirement: Restore confirmation focus
The restore confirmation dialog SHALL open with focus on Cancel, so Enter right after opening it cancels. Esc SHALL close it, and focus SHALL return to the Restore… button that opened it.

#### Scenario: Esc cancels a restore
- **GIVEN** focus is on a backup row's Restore… button
- **WHEN** the user presses Enter, then Esc
- **THEN** the dialog opens naming the backup's date with focus on Cancel, then closes with focus back on that row's Restore… button
