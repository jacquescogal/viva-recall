# Design

## Context

Today `ThemeControl` is mounted in the sidebar of `App` once setup is complete. It does two jobs: it renders the radio group (pick applies `data-theme`, saves to localStorage, sends `appearance:setTheme`), and on mount it sends the saved choice to main once (guarded by a ref for StrictMode), which keeps the main process's copy (for the native window background, T-031/T-033) current. Pre-paint application of the saved choice is done by `public/theme-init.js`, which is unaffected.

## Goals / Non-Goals

**Goals:**
- Control lives only in Settings mode of `SetupScreen`.
- The once-per-load send to main survives, independent of which screen is shown.

**Non-Goals:**
- Changing theme storage, `theme-init.js`, the main-process handler, or Enter/Shift+Enter behaviour on Write cards.

## Decisions

- Split the mount send out of `ThemeControl` into a `useMirrorSavedTheme()` hook exported from `ThemeControl.tsx` and call it at the top of `App` (before the setup-complete early return, so it also runs during the first-run wizard, as a window load). The ref guard keeps it to one send under StrictMode. `ThemeControl` then only sends on pick, so opening Settings does not send again. Alternative considered: keep the mount send in the control and also add one in App; rejected because it would send twice per load whenever Settings is opened.
- `ThemeControl` is rendered inside a `Panel title="Appearance"` only in `mode === 'settings'`.
- `systemHint`, `DARK_QUERY` and the OS-dark tracking hook are removed since nothing else uses them; `resolveTheme` stays (it states the System rule and is tested).
- CSS: `.theme-control` loses `margin-top: auto` (that pinned it to the sidebar bottom); the control gets a max width so the segmented control doesn't stretch across the Settings page. `.theme-hint` is removed.

## Risks / Trade-offs

- The theme is now one click further away; accepted per user testing.
