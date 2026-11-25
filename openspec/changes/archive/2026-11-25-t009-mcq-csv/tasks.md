# Tasks

- [x] 1. Add the `options` column to `toCsv` and write MCQ options from `CardService.exportCsv`
- [x] 2. Add `options` to `ImportMapping`/`ImportCard` types and the IPC zod schema
- [x] 3. Guess the options column from the header and turn rows with options into validated MCQ plan cards in `buildPlan`
- [x] 4. Create MCQ cards (ready, scheduled, not queued) in `CardService.import` for both modes
- [x] 5. Add the Options column select, options in the sample and the invalid-row hint to `ImportPanel`
- [x] 6. Tests: CSV round trip with MCQ cards, plan validation, import service, IPC schema
