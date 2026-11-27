# Tasks

## 1. Dependency

- [x] 1.1 Add `fzstd` to `dependencies` and regenerate `THIRD_PARTY_NOTICES.md` with `npm run licenses`

## 2. Decoders

- [x] 2.1 `src/main/import/package/zstd.ts`: bounded streaming zstd (frame scanner for window, dictionary, block and end-of-stream checks; output cap)
- [x] 2.2 `src/main/import/package/protobuf.ts`: minimal protobuf field reader
- [x] 2.3 `src/main/import/package/zstdWorker.ts` + `zstdDecoder.ts`: every decode in a terminable worker thread with a time limit from its output cap, cancellation, crash handling and one worker per package read; built as its own entry (electron-vite and the test bundle)

## 3. Reader

- [x] 3.1 Child side (`collection.ts`, `collectionReader.ts`, `readCollectionInChild.ts`): `format` in the request, collation rewrite, schema-18 structure check and reading, cloze fallback
- [x] 3.2 Parent side (`readPackage.ts`, `types.ts`): collection preference, `meta` version check, compressed media list and media, bounded collection decompression into the temp folder, time limit from decompressed size

## 4. Tests

- [x] 4.1 `readPackage.test.ts`: newer-format fixtures built in code (schema-18 database, in-test zstd encoder, protobuf writer) covering every scenario in the delta spec; zstd/protobuf unit tests

## 5. Verification

- [x] 5.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `npm run licenses:check`, `openspec validate --specs --strict` and `openspec validate t102-newer-package-format --strict` pass
