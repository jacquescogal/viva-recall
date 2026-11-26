## 1. Main process

- [x] 1.1 Refuse an e2e user-data directory that doesn't realpath strictly inside os.tmpdir(); unit-test inside, outside and the temp dir itself
- [x] 1.2 Record external link opens as blocked (`via: 'external'`) in e2e mode instead of calling shell.openExternal; unit-test

## 2. Runner

- [x] 2.1 Fail, not skip, when the card search box or Study history panel is missing
- [x] 2.2 Assert the exact screenshot name set per theme
- [x] 2.3 Trigger a window.open in the run and assert it was recorded, not opened
- [x] 2.4 Replace fixed sleeps with DOM-condition waits where one exists

## 3. Checks

- [x] 3.1 Run npm run e2e, npm test, typecheck, lint and openspec validate --strict; look at the PNGs
