# Tasks

## 1. PDF reading

- [x] 1.1 Add pdfjs-dist 5.4.624 as an exact devDependency. List it as bundled in `scripts/third-party-notices.mjs`
  (skipping its optional canvas), then run `npm run licenses`. Verify: `npm run licenses:check` passes and
  `THIRD_PARTY_NOTICES.md` lists pdfjs-dist under Apache-2.0.
- [x] 1.2 Add `pdf.ts` (locked-down pdfjs, page loop through `TextBudget`, PDF errors) and register `.pdf`. Verify:
  the `.pdf` tests in `pdf.test.ts` (two pages, gaps, scanned, whitespace, password, restricted, damaged, at/over
  the limit, budget stop) pass.
- [x] 1.3 Lock down the child in `sourceReader.ts`: memory guard thread, no network globals, no canvas module, and
  `--disallow-code-generation-from-strings` in `readSource.ts`. Refuse the memory guard's stop as too large, naming
  1024 MB. Verify: the hostile PDF tests in `pdf.test.ts` pass, and so do the existing `readSource.test.ts` tests.
- [x] 1.4 Bundle pdfjs-dist into the test reader (`buildCollectionReader.ts`) and the app's child entry. Verify:
  `electron-vite build` emits `out/main/pdf-*.js` and `pdf.worker-*.js`, `check-main-build.mjs` passes, and the
  suites pass against `VR_SOURCE_READER=out/main/sourceReader.js`.

## 2. Carry-overs from the previous change

- [x] 2.1 `TextBudget.add` keeps a whitespace-only run as one character and gives `no_text` past the total when only
  whitespace was seen. Count .docx tabs, breaks and no-break hyphens and .pptx `a:br` through it. Verify: the
  whitespace and tabs tests in `extract.test.ts` pass.
- [x] 2.2 Keep a heading flag per open .docx paragraph. Verify: the "heading whose paragraph holds a text box" test
  passes.
- [x] 2.3 Reflow the `electron.vite.config.ts` comment and note pdfjs in it. Verify: `npm run lint` and
  `npm run typecheck` pass.

## 3. Checks

- [x] 3.1 Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict`
  and `openspec validate t118-pdf-extraction --strict`. All pass.

## 4. Verification fixes

- [x] 4.1 Give core-js (embedded in pdfjs-dist) its own notice through an `EMBEDDED` list in
  `scripts/third-party-notices.mjs`, and put node-readable-to-web-readable-stream in `NOT_SHIPPED`. Verify:
  `npm run licenses:check` passes and `THIRD_PARTY_NOTICES.md` has core-js@3.47.0.
- [x] 4.2 Word the heap refusal for a .pdf as too much text or too complex. Verify: the new `readSource.test.ts`
  test passes.
- [x] 4.3 Check in `check-main-build.mjs` that every relative require in out/main resolves inside it. Verify: it
  passes on the build, and fails when `pdf-*.js` is removed.
- [x] 4.4 Record the flat page tree limit (about 8,000 pages) in design.md and the card-sources delta. Verify:
  `openspec validate t118-pdf-extraction --strict` passes.
