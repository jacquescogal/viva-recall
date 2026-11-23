## MODIFIED Requirements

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

### Requirement: Settings can be edited later
The system SHALL let the user change marker, agent, and key settings after setup. Switching to Laya, or changing the Laya checkpoint, SHALL start recalibration (see marker-calibration). Switching to Jev, or changing the Jev model version, SHALL NOT ask for calibration.

#### Scenario: Switch from Jev to Laya
- **WHEN** the user changes the marker from Jev to Laya in settings
- **THEN** the app requires calibration for the new marker profile before more answers can be auto-marked

#### Scenario: Change the Jev model version
- **WHEN** the user changes the pinned Jev model version in settings
- **THEN** no recalibration notice is shown and answers keep being auto-marked with thresholds 0.7 / 0.3
