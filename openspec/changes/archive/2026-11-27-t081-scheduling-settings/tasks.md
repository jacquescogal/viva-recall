## 1. Shared pieces

- [x] 1.1 Add `NumberField` + `parseWholeNumber`; make `LimitField` and the Study options limit rows use it (existing LimitSettings/DeckPane tests stay green)
- [x] 1.2 Repo `deckRetention` / `inheritedRetention`, `deckRetentionForCard` reusing them; `decks:inheritedRetention` IPC with the global fallback (repo + ipc tests)
- [x] 1.3 Doc note on `scheduler.ts` `step()` that the default parameters mean fuzz on (read the diff)

## 2. Settings

- [x] 2.1 `SchedulingSettings` section (retention %, maximum interval, fuzz, future-only note, spot for the estimate) after Daily limits (Setup tests: defaults, 85 → 0.85, fuzz off, invalid refused inline)
- [x] 2.2 One validation path for Save settings and Test connections; combined-save test (limits + keep-days + retention in one `config:save`); Test connections refuses invalid limit and interval (Setup tests)
- [x] 2.3 Settings Tab walk includes the scheduling fields (Setup test)

## 3. Deck Study options

- [x] 3.1 Desired retention row (Use default / Inherit from / Custom) calling `decks:setRetention` (DeckPane tests: 0.8 sent, null for default, inherited label, invalid refused)
- [x] 3.2 App test: Use default (N) and (N%) reflect a new default after Settings are saved

## 4. e2e and checks

- [x] 4.1 e2e: `settings-scheduling` and `library-deck-retention` shots in EXPECTED_SHOTS, Settings Tab walk updated, `.deck-limits` count is 0 after Use default; read the screenshots
- [x] 4.2 `openspec validate --strict`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e` pass
