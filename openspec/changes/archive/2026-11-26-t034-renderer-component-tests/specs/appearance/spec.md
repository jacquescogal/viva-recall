## ADDED Requirements

### Requirement: Theme mirror wiring is covered by a component test
The project SHALL have a renderer component test that mounts the theme control under React StrictMode with a stubbed preload bridge and checks how often the theme choice is sent to the main process. It SHALL run under `npm test`.

#### Scenario: One send on mount under StrictMode
- **GIVEN** a saved theme choice of Dark
- **WHEN** the theme control mounts under React StrictMode
- **THEN** the preload bridge receives `appearance:setTheme` with `dark` exactly once

#### Scenario: One send per pick
- **GIVEN** the theme control is mounted under React StrictMode
- **WHEN** the user picks Light and then System
- **THEN** the preload bridge receives one further `appearance:setTheme` for each pick, with `light` and then `system`
