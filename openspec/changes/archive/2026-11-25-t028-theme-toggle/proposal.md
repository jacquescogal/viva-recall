# Proposal

## Why

The app always follows the operating system's colour scheme. Users who want a light app on a dark desktop (or the other way round) have no way to choose. A small Light / Dark / System control fixes this without changing the default.

## What Changes

- Add a three-way theme control (Light, Dark, System) at the bottom of the main app sidebar. It shows the current choice and works with the keyboard.
- Picking a choice applies it right away, with no reload.
- The choice is remembered across restarts. A fresh install starts on System, which follows the OS colour scheme as the app does today.
- A remembered Light or Dark choice is applied before the first paint, so a Dark user does not see a light flash on startup.
- Colour tokens in `styles.css` can be forced to light or dark by a `data-theme` attribute on the document root. With no attribute (System), they follow the OS preference.

## Capabilities

### New Capabilities
- `appearance`: how the app picks its colour theme. Covers the user's Light / Dark / System choice, its default, how it persists, and how it is applied.

### Modified Capabilities
None.

## Impact

- `src/renderer/src/styles.css`: the token definitions move to `light-dark()` pairs switched by `color-scheme`. Sidebar layout changes so the control can sit at the bottom.
- `src/renderer/src/theme.ts` (new): pure theme logic, plus `theme.test.ts`.
- `src/renderer/public/theme-init.js` (new) and `src/renderer/index.html`: a tiny blocking script applies the saved theme before first paint.
- `src/renderer/src/App.tsx`: render the control at the sidebar bottom (small edit).
- No IPC, database or main-process changes.

## Assumptions

- Persistence uses renderer `localStorage` rather than the settings table over IPC. IPC is asynchronous, so the renderer would have to wait (or paint first and flash) before it knew the theme. `localStorage` can be read synchronously before first paint. Theme is a per-machine display preference, so it does not need to travel with the card database.
- "No light flash" covers the page content. The native window background Electron shows before the renderer loads is out of scope, because the main process cannot read renderer `localStorage`. The main-process code is not in this task's paths.
- The System option shows a small hint naming the colour the OS currently gives (for example "following OS: dark"), so "shows the current choice" stays meaningful when System is selected.
