# Tasks

## 1. Study history heatmap

- [x] 1.1 Roving tab stop on heatmap days with ←/→/↑/↓/Home/End, a visible focus ring and a fixed-height detail line; verify with StudyStats.test.tsx (ArrowLeft from today shows the previous day's date and count)
- [x] 1.2 Recall by deck list is a Tab stop only when it overflows (more than 6 decks); verify with a StudyStats.test.tsx case

## 2. Forecast calendar

- [x] 2.1 Month buttons keep focus through loading and when Previous disables; "Next due" falls back to the day; verify with StudyStats.test.tsx

## 3. Deck picker

- [x] 3.1 Button ↓/↑ open; list Home/End, Space toggle (multi) and Ctrl/⌘+A gated on "in the list"; focus returns to the button on Esc/choose/create; verify with new DeckPicker.test.tsx
- [x] 3.2 Tab / Shift+Tab close and move on; focus leaving closes; autoOpen focuses after the parent's panel hook; verify with DeckPicker.test.tsx and the existing DeckPane / Library / CardDetail tests

## 4. Session summary and help

- [x] 4.1 Return focus to the missed card's link after visiting it; verify with Study.test.tsx
- [x] 4.2 STUDY block in shortcuts.ts lists heatmap/calendar and picker keys; verify shortcuts.test.ts / Dialog.test.tsx still pass

## 5. Verification

- [x] 5.1 npm test, npm run typecheck, npm run lint and npm run e2e pass; study-lobby and study-history screenshots checked in light and dark
