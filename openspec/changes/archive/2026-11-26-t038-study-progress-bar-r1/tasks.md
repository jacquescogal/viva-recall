## 1. Fixes

- [x] 1.1 Compute "left" from cards finished in `progressText(current, done, total)`; update its tests
- [x] 1.2 Treat a focused progress bar as in-card for the multiple-choice key handler
- [x] 1.3 Hide the popup on Escape
- [x] 1.4 Drop the `.spread` wrapper around the Study heading

## 2. Tests

- [x] 2.1 Study test: value text after the last card is finished reads "0 left"
- [x] 2.2 Study test: Shift+Tab to the bar, press 1 chooses option 1, Enter submits
- [x] 2.3 Run npm test, typecheck and lint
