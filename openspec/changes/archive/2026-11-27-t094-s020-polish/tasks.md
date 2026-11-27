# Tasks

## 1. Edit forms module

- [x] 1.1 Move `EditCard`, `ClozeEditCard`, `McqEditCard`, `CardTags`, `clozeSavedMessage`, `sameTagSet` and the schedule choices into `src/renderer/src/screens/cardEdit/` (one form per file, `index.ts`), and import them in `CardDetail.tsx`; verify with `npm run typecheck` and the unchanged CardDetail tests
- [x] 1.2 Add a unit test for `clozeSavedMessage` and `sameTagSet` in the new module; verify with `npm test`

## 2. Cloze Confirm saves the previewed text

- [x] 2.1 Make the cloze save snapshot passage and extra, commit the snapshot, and drop the preview when the form changes; verify with new CardDetail tests (confirm sends the snapshot, a change behind the dialog closes it and saves nothing, a change while the preview loads saves nothing)
- [x] 2.2 Test that focus lands on the remaining card's heading after this card's gap is deleted; verify with `npm test`

## 3. Bulk tags use readTagText

- [x] 3.1 Use `readTagText` in the Library `TagPanel`; verify with Library tests (same message as Write cards for an over-long tag, Remove accepting 21 tags, empty text asking for a tag)

## 4. Checks

- [x] 4.1 Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate --specs --strict` and `openspec validate t094-s020-polish --strict`; all pass
