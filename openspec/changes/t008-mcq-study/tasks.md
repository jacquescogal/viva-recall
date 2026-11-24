# Tasks

## 1. Storage and queue

- [x] 1.1 Add migration 10 rebuilding `marks` with nullable `check_set_id`/`marker_profile_id`, update `MarkRow`/`insertMark` types; verify with a migration test that existing marks and their log/appeal links survive and NULL refs are accepted
- [x] 1.2 Lift the `kind = 'free'` filter in `Repo.dueCards`; verify with a test that `dueCards`, `deckStats` due counts and `readySchedules` agree for a deck with free and multiple-choice cards

## 2. Marking rule and study service

- [x] 2.1 Add pure `markChoice` in `src/main/domain/mcq.ts`; verify unit tests for correct, wrong, case/space-insensitive identity and unknown option
- [x] 2.2 `StudyService.due` adds shuffled `choices` to multiple-choice items; `submit` marks multiple-choice answers deterministically, records the mark and an `auto` log entry with answer time, ignores manual marking; verify study tests (no marker call, Good/Again, Easy upgrade, shuffle across sessions, identity marking, answer duration)
- [x] 2.3 `AppealService.open` refuses multiple-choice marks; verify an appeals test

## 3. Renderer

- [x] 3.1 Add `choiceKey` to `keys.ts`; verify keys tests (1..count, beyond count, modifiers, repeat, IME)
- [x] 3.2 Study screen: numbered option list, click/number to choose, Enter/Submit to submit, result highlighting the correct and wrong pick, no Dispute; card detail hides Dispute and check version for multiple-choice marks; verify with `npm run typecheck` and `npm test`
