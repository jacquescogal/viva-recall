## 1. Defaults

- [x] 1.1 Make `DEFAULT_CONFIG.limits` use `DEFAULT_LIMITS` from `domain/limits.ts` (one definition), with a test

## 2. Settings

- [x] 2.1 Add `components/LimitSettings.tsx` (two number fields, validation, explanation) and place it after Appearance in Settings; block Save settings while a field is invalid
- [x] 2.2 Setup tests: saving 20 new cards per day sends `limits.newPerDay: 20` and announces the save; an invalid value is refused

## 3. Deck pane

- [x] 3.1 Add `deckLimits` / `limitsLine` helpers to `deckPane.ts` with unit tests
- [x] 3.2 Add the Study options button and form (`'options'` DeckForm) and the limits line to `DeckHeader`; pass the default limits from App through LibraryScreen
- [x] 3.3 DeckPane tests: custom 10 sends `{newPerDay: 10, reviewsPerDay: null}`, Use default sends null, form starts from the deck's limits, Esc closes with focus on Study options

## 4. End to end

- [x] 4.1 e2e: Settings Tab walk includes the limit fields; screenshots `settings-daily-limits` and `library-deck-study-options`; save and clear an override from the form; keyboard walkthrough opens Study options and closes it with Esc
- [x] 4.2 Run tests, typecheck, lint and e2e; read the new screenshots
