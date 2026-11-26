# Proposal

## Why

The T-031 review left three loose ends in the native-window-background work: the `appearance:setTheme` handler has no test of its own, the settings key `theme` is un-namespaced next to other settings, and the once-on-mount mirror in the theme control has an empty dependency list that reads like a mistake.

## What Changes

- The main process stores the mirrored theme choice under `appearance.theme` instead of `theme`. When only the legacy `theme` setting exists (someone ran the T-031 build), it is still used for the window background, so the earlier choice is kept.
- The `appearance:setTheme` handler validates the choice itself and rejects anything other than light, dark or system without storing it (defence in depth; the IPC layer already validates payloads).
- A handler-level test drives `buildHandlers` with a memory repo.
- The theme control's once-on-mount mirror is ref-guarded and documented, so its empty dependency list is clearly intentional.

## Capabilities

### New Capabilities

### Modified Capabilities
- `appearance`: adds the requirement "Main process keeps a validated copy of the theme choice" (namespaced key, legacy fallback, rejection of invalid values, once-per-load mirror).

## Impact

- `src/main/windowTheme.ts`, `src/main/index.ts` (reads the setting via a new helper), `src/main/ipc.ts`
- Tests: `src/main/ipc.test.ts` (new), `src/main/windowTheme.test.ts`
- `src/renderer/src/components/ThemeControl.tsx`
- No migration: the legacy key is read as a fallback and is left in place.

## Assumptions

- The legacy `theme` row is not deleted or rewritten on read; the next `appearance:setTheme` (sent once on every renderer mount) writes `appearance.theme`, which then takes precedence. Leaving the old row is harmless and avoids a write on a read path.
- "Rejected" at the handler level means the handler throws (which `registerIpc` turns into an IPC error value), consistent with other handlers.
- `src/main/index.ts` is touched (outside the listed paths) only to call the new key-with-fallback reader; without that the fallback criterion cannot be met at startup.
