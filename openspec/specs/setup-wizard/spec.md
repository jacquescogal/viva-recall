# setup-wizard

## Purpose

First-run and settings flow: marker choice, per-agent LLM providers, connection tests, secure key storage and data-sharing disclosure.

## Requirements

### Requirement: First-run setup wizard
The system SHALL show a setup wizard on first launch, and SHALL block access to authoring and study until the user has configured a marker, a check-generator agent, and an appeal agent. When setup finishes, the app SHALL open calibration if Laya is the marker, and the card library if Jev is.

#### Scenario: First launch
- **WHEN** the app starts and there is no saved configuration
- **THEN** the setup wizard opens and the main study and authoring screens are unavailable

#### Scenario: Setup completed
- **WHEN** the user finishes every wizard step with Jev selected and every connection test passes
- **THEN** the configuration is saved and the app opens the card library, ready to auto-mark, with no calibration step

#### Scenario: Setup completed with Laya
- **WHEN** the user finishes every wizard step with Laya selected and every connection test passes
- **THEN** the configuration is saved and the app opens calibration

### Requirement: Marker selection
The system SHALL let the user choose Jev (recommended) or Laya (experimental) as the marker. For Jev, the wizard SHALL collect a TypeSafe API key and a pinned model version (default `jev-1.14.0`). For Laya, the wizard SHALL collect the base URL of a Laya server the user runs themselves (`laya-serve` or `laya-mlx-serve`, default `http://localhost:8000`) and the checkpoint to pin on every request (default `english`), and SHALL NOT install or launch Laya.

#### Scenario: Jev selected
- **WHEN** the user chooses Jev and enters an API key
- **THEN** the wizard stores the key securely and records the pinned model version

#### Scenario: Laya selected but unreachable
- **WHEN** the user chooses Laya and the base URL does not respond
- **THEN** the wizard shows an error explaining how to start the Laya server, and does not let the user continue

### Requirement: Per-agent LLM configuration
The system SHALL let the user set a provider type, base URL, model name, and API key separately for the check-generator agent and the appeal agent, with a "use the same settings for all agents" shortcut. Supported provider types SHALL be OpenAI-compatible chat completions (which covers OpenAI, Gemini's OpenAI-compatible endpoint, OpenRouter, and local servers) and Anthropic Messages.

#### Scenario: Gemini free tier via OpenAI-compatible endpoint
- **WHEN** the user enters Gemini's OpenAI-compatible base URL, a Gemini model name, and their key for the generator
- **THEN** the generator agent uses that endpoint for all generation calls

#### Scenario: Shared configuration
- **WHEN** the user turns on "use the same settings for all agents"
- **THEN** both agents use one provider, model, and key, and editing that one entry updates both

### Requirement: Connection testing
The system SHALL test each configured agent and the marker with a minimal request before saving, and SHALL show a pass or fail result per agent with the provider's error message on failure.

#### Scenario: Invalid key
- **WHEN** a connection test returns an authentication error
- **THEN** that agent is marked as failed with the provider's message, and the other agents' results are still shown

### Requirement: Secure key storage
The system SHALL encrypt API keys with Electron `safeStorage` and keep them only in the main process. Keys SHALL NOT be sent to the renderer, written to logs, or stored in plaintext in SQLite.

#### Scenario: Renderer requests configuration
- **WHEN** the renderer loads settings for display
- **THEN** it receives each key only as a masked value (for example `sk-…a91f`), never the full key

### Requirement: Data-sharing disclosure
The wizard SHALL tell the user that card questions, answers, and study answers are sent to the providers they configure, and SHALL say that Laya keeps marking on the user's own machine.

#### Scenario: Disclosure shown
- **WHEN** the user reaches the final wizard step
- **THEN** the disclosure lists each configured provider and the kind of data sent to it

### Requirement: Settings can be edited later
The system SHALL let the user change marker, agent, and key settings after setup. Switching to Laya, or changing the Laya checkpoint, SHALL start recalibration (see marker-calibration). Switching to Jev, or changing the Jev model version, SHALL NOT ask for calibration.

#### Scenario: Switch from Jev to Laya
- **WHEN** the user changes the marker from Jev to Laya in settings
- **THEN** the app requires calibration for the new marker profile before more answers can be auto-marked

#### Scenario: Change the Jev model version
- **WHEN** the user changes the pinned Jev model version in settings
- **THEN** no recalibration notice is shown and answers keep being auto-marked with thresholds 0.7 / 0.3

### Requirement: Appearance section in Settings only
The Settings page SHALL include an Appearance section holding the theme control (see appearance). The first-run setup wizard SHALL NOT include an Appearance section or step.

#### Scenario: Settings has Appearance
- **WHEN** the user opens the Settings page after setup
- **THEN** an Appearance section with the Light, Dark and System choices is shown

#### Scenario: Wizard has no Appearance
- **WHEN** the first-run setup wizard is shown, at any step
- **THEN** no Appearance section and no theme choices are shown

### Requirement: Marker configuration is shown in Settings, not the sidebar
The main app sidebar SHALL NOT show the configured marker (such as "Marker: Jev …" or "Laya … (local)"). The marker configuration SHALL remain visible and editable on the Settings page. When the marker status check reports an error, the sidebar SHALL show a short "Marker unreachable" warning in the error colour; otherwise it SHALL show nothing about the marker.

#### Scenario: Sidebar has no marker line
- **GIVEN** setup is complete with any marker, and the marker is reachable
- **WHEN** the main app is shown
- **THEN** the sidebar shows only the app name and navigation items, with no "Marker:" line

#### Scenario: Marker reachable
- **GIVEN** setup is complete and the marker status check reports no error
- **WHEN** the main app is shown
- **THEN** the sidebar shows no marker line

#### Scenario: Marker unreachable
- **GIVEN** setup is complete and the marker status check reports an error
- **WHEN** the main app is shown
- **THEN** the sidebar shows a red "Marker unreachable" line and no "Marker:" configuration line

### Requirement: Settings text size matches other screens
The Settings page and setup wizard SHALL use the app's shared text sizes: radio and
checkbox option labels SHALL use the same size as option labels on other screens,
and paragraph text the same body size.

#### Scenario: Marker radio labels
- **WHEN** Settings shows the Jev / Laya marker radios
- **THEN** their labels are the same size as the Write cards "Write / From notes" labels

#### Scenario: Shared agent settings checkbox
- **WHEN** Settings shows "Use the same settings for all agents"
- **THEN** its label is the same size as other screens' inline option labels

### Requirement: Connection test outcome is announced
When a connection test starts and when it ends, the outcome SHALL be announced to assistive technology as a status, without moving focus: that the test is running, then either that all connections passed, or how many failed and which, or the error that stopped the test.

#### Scenario: One connection fails
- **WHEN** the user runs the connection test and the appeal agent fails while the others pass
- **THEN** the status announces "1 of 3 connections failed: appeal." and the per-target results table is shown

#### Scenario: All pass
- **WHEN** every connection passes
- **THEN** the status announces "All connections passed."

### Requirement: Settings apply as they are changed
The Settings page SHALL have no Save button: every setting SHALL be saved as soon as it is changed. A pick (a segmented bar, select or checkbox) SHALL save at once; a typed field SHALL save when it is left or Enter is pressed in it, never on each keystroke, and leaving it unchanged SHALL save nothing. A field holding an invalid value SHALL show its error inline and SHALL NOT be saved. No settings change SHALL make a model call; Test connections stays an explicit button.

#### Scenario: Pick saved at once
- **WHEN** the user picks 3 in Default multiple-choice options
- **THEN** the setting is saved and focus stays on the select

#### Scenario: Typed value saved when done
- **WHEN** the user types in New cards per day
- **THEN** nothing is saved until the field is left or Enter is pressed, and then it is saved once

#### Scenario: Invalid value not saved
- **WHEN** Reviews per day holds 10000 and the user presses Enter in it
- **THEN** nothing is saved and the field shows "Enter a whole number from 0 to 9999."

### Requirement: Saving settings is announced
Each Settings section SHALL have a status line by its title that says "Saved" after a save of that section, without moving focus, announced politely. A save that fails, or a value refused, SHALL be said there instead ("Not saved: …"), once, with no second error notice; refusing it again SHALL announce it again. Putting the field back to its saved value SHALL clear the refusal.

#### Scenario: Save succeeds
- **WHEN** the user changes Leech threshold to 5 and leaves the field
- **THEN** the Leeches section's status says "Saved"

#### Scenario: Repeated refusal is announced again
- **WHEN** Reviews per day holds 10000 and the user presses Enter in it twice
- **THEN** nothing is saved, each press announces "Not saved: Daily limits: Enter a whole number from 0 to 9999." in the Daily limits status without moving focus, and no error notice repeats it

### Requirement: Wizard marks the current step
The setup wizard's step indicator SHALL mark the current step for assistive technology.

#### Scenario: Second step
- **WHEN** the wizard shows its second step
- **THEN** "2. Agents" is marked as the current step and no other step is

### Requirement: Backups section in Settings only
The Settings page SHALL include a Backups section listing every backup with its date, kind and size, newest first, with Back up now, Restore… on each row, Restore from file…, Open backups folder and a "Keep daily backups for N days" field (1–60, saved when the field is left or Enter is pressed). The first-run setup wizard SHALL NOT show it.

#### Scenario: Back up now
- **WHEN** the user activates Back up now in Settings
- **THEN** a new manual backup appears at the top of the list and its creation is announced as a status

#### Scenario: Wizard has no Backups section
- **WHEN** the first-run setup wizard is shown, at any step
- **THEN** no Backups section is shown

### Requirement: Restore asks for confirmation
Choosing Restore… on a backup, or picking a file with Restore from file…, SHALL open a confirmation dialog that names the backup's date (or the file), warns that changes made since then will be replaced, and says a safety backup of the current data is taken first. Nothing SHALL be replaced until the user confirms; Cancel SHALL close the dialog without changes. Once confirmed, the restore SHALL NOT be cancellable: Cancel, Esc and clicking outside do nothing until it ends.

#### Scenario: Cancel a restore
- **GIVEN** the restore confirmation for a backup is open
- **WHEN** the user cancels
- **THEN** the dialog closes and the study data is unchanged

#### Scenario: No cancelling mid-restore
- **GIVEN** the user confirmed a restore that is still running
- **WHEN** the user presses Esc or Cancel
- **THEN** the dialog stays open

#### Scenario: Refused restore
- **WHEN** the user confirms a restore that is refused
- **THEN** the dialog stays open and shows the error, and the study data is unchanged

### Requirement: Last backup failure is shown
When a backup or backup cleanup has failed since the app started, the Backups section SHALL show when it happened and the error message as a status. The outcome of Back up now SHALL likewise be shown in the section, not only announced.

#### Scenario: A failed backup
- **GIVEN** the daily backup failed when the app started
- **WHEN** the user opens Settings
- **THEN** the Backups section shows the failure's time and message in a status region

### Requirement: Scheduling section in Settings only
Settings SHALL have a Scheduling section after Daily limits, not in the wizard: Desired retention as a whole percent 70–97 saying higher means remembering more but reviewing more, Maximum interval in whole days 1–36500, and a "Fuzz due dates" checkbox with a one-line explanation. It SHALL show the saved values and say changes apply from each card's next review. Each value SHALL be saved as it is changed; an out-of-range value SHALL not be saved and SHALL show an inline error naming the range.

#### Scenario: Defaults shown
- **WHEN** Settings is opened and the scheduling settings were never changed
- **THEN** Desired retention shows 90, Maximum interval shows 36500 and Fuzz due dates is checked

#### Scenario: Retention saved
- **WHEN** Desired retention is set to 85 and the field is left
- **THEN** the saved settings hold a desired retention of 0.85 and the Scheduling status says "Saved"

#### Scenario: Fuzz turned off
- **WHEN** Fuzz due dates is unchecked
- **THEN** the saved settings have fuzz off

#### Scenario: Out-of-range retention refused
- **WHEN** Desired retention is set to 98, 69 or left empty and the field is left
- **THEN** nothing is saved and an error beside the field says it must be a whole number from 70 to 97

#### Scenario: Zero maximum interval refused
- **WHEN** Maximum interval is set to 0 and Enter is pressed
- **THEN** nothing is saved and an error beside the field says it must be a whole number of days from 1 to 36500

#### Scenario: Not in the wizard
- **WHEN** the first-run wizard is shown at any step
- **THEN** it has no Scheduling section

### Requirement: Each save carries every saved setting
Each Settings save SHALL carry every section's current valid values, so later saves keep earlier changes. Test connections, which waits for any save in progress and tests the saved settings, SHALL refuse while any field holds a value that can't be saved: it SHALL save nothing, test nothing and announce the error.

#### Scenario: Later saves keep earlier changes
- **WHEN** a daily limit, the backup keep-days and the desired retention are changed one after another
- **THEN** each is saved as its field is left, and the last save carries all three new values

#### Scenario: Test connections with an invalid field
- **WHEN** Reviews per day holds 10000, or Maximum interval holds 0, and Test connections is pressed
- **THEN** nothing is saved or tested and the status says the connections were not tested, naming the error
