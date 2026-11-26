## 1. Component

- [x] 1.1 Add `progressText` helper and `SessionProgress` component (bar, popup, progressbar aria)
- [x] 1.2 Add bar and popup styles in `styles.css` using light-dark() tokens

## 2. Study screen

- [x] 2.1 Replace the "i / N" text in `Study.tsx` with `SessionProgress`, finished = `i + (rated ? 1 : 0)`; keep the study-ahead badge

## 3. Tests

- [x] 3.1 Unit-test `progressText`
- [x] 3.2 jsdom component tests: fill, popup on hover/focus and hide on leave/blur, aria values, full at last card
- [x] 3.3 Run npm test, typecheck and lint
