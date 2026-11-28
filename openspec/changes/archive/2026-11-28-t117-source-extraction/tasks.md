# Tasks

## 1. Reading in the child

- [x] 1.1 Types, limits and `SourceError` messages naming each limit (`types.ts`, `limits.ts`); verified by unit tests on the messages and `sourceTimeoutMs`
- [x] 1.2 Linear XML scanner refusing DTDs and expanding only predefined/numeric references (`xml.ts`); decoding only collected text; verified by tests incl. deep nesting, a huge text run, an entity attack and entity-filled runs inside and outside collected elements
- [x] 1.3 .txt/.md decoding (BOM, invalid UTF-8, binary) and Markdown heading split (`text.ts`); verified by tests
- [x] 1.4 Bounded zip access and .docx/.pptx extraction (`ooxml.ts`, `docx.ts`, `pptx.ts`); verified by tests with fixtures built in code incl. a zip bomb and a lying part
- [x] 1.5 Format registry and `extractSource` with size and character limits (`format.ts`, `registry.ts`, `extract.ts`); verified by tests

## 2. Child process and build

- [x] 2.1 Child entry `sourceReader.ts` and parent `readSource` with size-derived timeout, kill on timeout/abort (`readSource.ts`, `index.ts`); verified by tests for a hanging reader, abort, pre-aborted signal, a dying reader, a reader that hangs after answering, 15 concurrent reads and the heap cap
- [x] 2.2 electron-vite entry, vitest bundle and env, `check-main-build.mjs` entry, e2e probe reading three slides through the built reader; verified by `npm test` and `npm run e2e`

## 3. Checks

- [x] 3.1 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t117-source-extraction --strict` pass
