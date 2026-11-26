# Proposal

## Why

User testing found the sidebar and the Write cards hints too busy: the theme control and its "Following OS" hint, plus the "Marker: …" line, sit under the navigation on every screen, and the Write cards hints repeat keyboard behaviour users already discover. The theme is a set-and-forget preference that belongs with the other settings.

## What Changes

- Remove the "Following OS: Dark/Light" hint shown under the theme control while System is chosen (and the now-unused hint helper and its tests).
- Move the Light / Dark / System control out of the sidebar into a new Appearance section on the Settings page. It keeps applying immediately, persisting, and sending each pick to the main process once. It is not shown in the first-run setup wizard.
- Keep sending the saved theme choice to the main process once per window load, now from the always-mounted app root, so the native window background stays right even though the control no longer mounts on every screen.
- Remove the "Marker: Jev …" / "Laya … (local)" line from the sidebar; the Settings page already shows the marker configuration. The sidebar keeps the unreachability warning: a short red "Marker unreachable" line shown only when the marker status check reports an error (decided by the user).
- Write cards, Multiple choice: the hint reads only "Multiple-choice cards need no generated checks." (Enter in an empty option still submits).
- Write cards, Free text: the hint reads only "Checks are generated in the background." (Shift+Enter still adds a new line).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `appearance`: the theme control moves from the sidebar bottom to the Settings page; the System hint is removed; the startup send to main and its component test no longer depend on the control being mounted.
- `card-authoring`: Write cards hint text for Free text and Multiple choice.
- `setup-wizard`: the Settings page gains an Appearance section that the wizard does not show; the sidebar no longer repeats the marker configuration.

## Impact

`src/renderer/src/App.tsx`, `components/ThemeControl.tsx` (+ test), `theme.ts` (+ test), `screens/Setup.tsx`, `screens/Author.tsx`, `styles.css`, new component tests for App and Setup, a config builder in `testing/fixtures.ts`, and the README component-test example (it no longer expects a mount send). No main-process or IPC changes.

## Assumptions

- The Appearance section is placed first on the Settings page and applies on pick, independently of the "Save settings" button (it is not part of the saved app config).
- The hint and keyboard behaviour for Write cards is recorded under `card-authoring` (the task's capabilities), not `multiple-choice-cards`; the existing keyboard requirements there are unchanged.
- `DARK_QUERY` and the OS-dark tracking in the control are removed along with `systemHint`, since nothing else used them.
