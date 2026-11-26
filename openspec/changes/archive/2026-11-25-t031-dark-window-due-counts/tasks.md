## 1. Native window background

- [x] 1.1 Add `src/main/windowTheme.ts` (`parseWindowTheme`, `windowBackground`) with tests, including a check that the colours match the `--bg` token in `styles.css`
- [x] 1.2 Add the `appearance:setTheme` IPC channel (shared schema, main handler storing the `theme` setting and updating the window background)
- [x] 1.3 In `src/main/index.ts`, create the window with `backgroundColor` from the stored choice and re-apply it on `nativeTheme` `updated`
- [x] 1.4 Mirror the choice from `ThemeControl` on mount and on every pick

## 2. System hint

- [x] 2.1 Add `systemHint(osPrefersDark)` to `theme.ts` with tests and use it in `ThemeControl`

## 3. Subdeck due counts

- [x] 3.1 Add a repo test: a subdeck whose only due cards are in an archived child has 0 due
- [x] 3.2 Add a pane test feeding real `deckStats` and visible-card counts into `subdeckRows`, and document the due-count contract in `deckPane.ts`
