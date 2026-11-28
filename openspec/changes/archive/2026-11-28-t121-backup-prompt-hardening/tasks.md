# Tasks

## 1. Backups

- [x] 1.1 `storeImages` re-hashes an existing store file when the live image is intact and replaces it if damaged; test both the damaged and the damaged-live cases
- [x] 1.2 `syncMediaStore` stats and deletes each store file on its own (`removeFile` option), recording failures; test one failing delete
- [x] 1.3 An unstat-able backup-named file counts as unreadable before any store delete; test
- [x] 1.4 Missing-image count covers referenced hashes only (shared `referencedHashesIn` in media.ts), with a fallback when references can't be read; tests in backup.test.ts and media.test.ts
- [x] 1.5 App-level restore notice on the Library (announced, Dismiss, no focus steal or navigation); e2e walkthrough check

## 2. Prompts and cards

- [x] 2.1 `MODEL_TEXT_READ_NOTE` for notes-to-cards and MCQ options; bump both versions; update prompts.test.ts
- [x] 2.2 `editText` clears automatic image-answer manual marking when the answer regains text; tests in modelText.test.ts
- [x] 2.3 prompts.test.ts collects prompt modules with `import.meta.glob`; repair-level test for a corrected answer keeping `[Image: chest]`'s reference
