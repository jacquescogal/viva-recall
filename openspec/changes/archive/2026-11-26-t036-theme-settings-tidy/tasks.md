# Tasks

## 1. Theme control

- [x] 1.1 Remove the System hint from `ThemeControl` and drop `systemHint` and its tests from `theme.ts` / `theme.test.ts`
- [x] 1.2 Move the mount-time send to main into a `useMirrorSavedTheme()` hook called from `App`; `ThemeControl` sends only on pick
- [x] 1.3 Render `ThemeControl` in an Appearance panel on the Settings page only (not the wizard); adjust `styles.css`

## 2. Sidebar and Write cards

- [x] 2.1 Remove `ThemeControl` and the "Marker:" line from the sidebar in `App.tsx`, keeping a red "Marker unreachable" line shown only when the marker status reports an error
- [x] 2.2 Shorten the Multiple choice and Free text hints in `Author.tsx`

## 3. Tests

- [x] 3.1 Update `ThemeControl.test.tsx` (one send per pick, none on mount) and add App tests (one send per load under StrictMode; sidebar has no theme control or Marker line; Marker unreachable shown only on a status error)
- [x] 3.2 Add Setup tests (Settings shows Appearance control; wizard does not) and Author tests (hint text; Enter in empty option submits; Shift+Enter adds a line)
- [x] 3.3 Run `npm test`, `npm run typecheck`, `npm run lint`
