# Tasks

## 1. Dependency

- [x] 1.1 Add `fflate` to `dependencies` and regenerate `THIRD_PARTY_NOTICES.md` with `npm run licenses`

## 2. Reader

- [x] 2.1 `src/main/import/package/types.ts`: `PackageContents`, `PackageLimits`, `DEFAULT_PACKAGE_LIMITS`, `PackageError`
- [x] 2.2 `src/main/import/package/zip.ts`: central directory reading with limit, name and duplicate checks; bounded streaming extraction with CRC check
- [x] 2.3 `src/main/import/package/readPackage.ts` (+ `index.ts`): collection choice, temp copy opened read-only and always removed, schema-11 reading, media list with lazy readers

## 3. Tests

- [x] 3.1 `src/main/import/package/readPackage.test.ts` builds fixture packages with better-sqlite3 and fflate and covers every scenario in the delta spec

## 4. Verification

- [x] 4.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t101-deck-package-reader --strict` pass
