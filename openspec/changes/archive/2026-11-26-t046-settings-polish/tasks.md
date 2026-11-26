## 1. Styles

- [x] 1.1 Style `select` with `appearance: none`, token colours and a gradient chevron; give `.deck-state-control select` room for it
- [x] 1.2 Keyboard-only, shape-following focus rings for radios (token-drawn radio) and checkboxes; keep the segmented control's rounded ring

- [x] 1.3 Forced-colours media query: native radios/selects, `Highlight` focus ring; theme control inputs fill their option

## 2. Settings

- [x] 2.1 Use `label.inline` for the marker radios and the shared-agents checkbox in `Setup.tsx`

## 3. Verification

- [x] 3.1 e2e: add the `write-radio-focus` shot (keyboard-focused radio) to `e2e/run.mjs` and the README, plus forced-colours and theme-input-size checks
- [x] 3.2 Run `npm test`, typecheck, lint and `npm run e2e`; review light/dark Settings and the focus shot
