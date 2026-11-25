# Design

## Context

`styles.css` declares light colour tokens on `:root` and redeclares all of them inside `@media (prefers-color-scheme: dark)`. Nothing in the renderer knows about themes. The page CSP is `default-src 'self'`, so inline `<script>` is blocked. Electron 33 ships Chromium 130.

## Goals / Non-Goals

**Goals:**
- Force light or dark from a `data-theme` attribute on `<html>`. With no attribute, follow the OS.
- Declare each colour token once.
- Apply a saved choice before first paint.
- Keep the theme rules in a pure, unit-tested module.

**Non-Goals:**
- Native window background before the renderer loads, which is main-process code. See the proposal's Assumptions.
- Per-screen or custom themes.

## Decisions

1. **Use `light-dark()` tokens switched by `color-scheme`.** Each token becomes `--bg: light-dark(<light>, <dark>)`. `:root` sets `color-scheme: light dark`, so the OS decides (System). `:root[data-theme='light']` sets `color-scheme: light` and `:root[data-theme='dark']` sets `color-scheme: dark`. Every token is declared exactly once, and native controls and scrollbars follow too. *Alternative:* keep the media query and add `[data-theme='dark']` and `:not([data-theme='light'])` blocks. That needs the dark palette twice, which the task asks us to avoid. Chromium has supported `light-dark()` since version 123, so it works here.
2. **Persist in `localStorage` under the key `viva-recall.theme`.** It can be read synchronously before first paint. An IPC round trip to the settings table is asynchronous and would mean either a flash or holding back the render. The theme is a per-machine display preference, so keeping it out of the card DB is fine. *Alternative:* the settings table via IPC, rejected for the reason above.
3. **Pre-paint script.** `src/renderer/public/theme-init.js` is a classic, render-blocking script, loaded by `<script src="./theme-init.js">` in `<head>`. Vite copies `public/` as-is, so it works in dev and in the `file://` build. A module script would be deferred, and an inline script is blocked by the CSP. The script mirrors `theme.ts`, and a test runs the script against fake `localStorage` and `document` objects to check it agrees with the module for every stored value. Vite prints a harmless "can't be bundled without type=module" notice for it.
4. **`theme.ts` pure module.** It exports `THEME_CHOICES`, `THEME_STORAGE_KEY`, `parseThemeChoice`, `resolveTheme(choice, osPrefersDark)`, `themeAttribute(choice)`, `loadThemeChoice(storage)`, `saveThemeChoice(storage, choice)` and `applyThemeChoice(root, choice)`. It takes the storage and root element as parameters, so tests need no DOM.
5. **Control.** A `role="radiogroup"` built from native radio inputs inside labels, styled as a segmented control. Native radios give Tab entry, arrow-key movement and the checked state for free. A `:focus-visible` outline goes on the label. The sidebar becomes a sticky, viewport-tall flex column, and the control sits in a footer pushed down with `margin-top: auto`. The App.tsx edit stays a single component render (`ThemeControl` in `components/ThemeControl.tsx`), so it does not clash with T-022.

## Risks / Trade-offs

- [The `localStorage` origin differs between dev (`http://localhost`) and the packaged build (`file://`)] → The choice is not shared between dev and prod. That is acceptable for a display preference.
- [The init script and `theme.ts` drift apart] → A parity test runs the real script file.
- [The sticky sidebar changes layout on long screens] → Only `.nav` positioning changes. The width and the main column are untouched.
