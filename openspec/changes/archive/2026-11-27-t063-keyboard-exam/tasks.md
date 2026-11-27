# Tasks

## 1. Review mode

- [x] 1.1 ExamReviewView: question heading, ← / → / Esc keys (skip text fields and the question list), focus on the heading after each move
- [x] 1.2 ExamScreen: return from the appeal to the same question with focus on Dispute (heading as fallback)

## 2. Running exam, setup, marking

- [x] 2.1 Submit confirmation: useInlinePanel (focus Cancel, Esc cancels, focus back on an enabled Submit exam)
- [x] 2.2 ExamMarking: tooltips on marks and tally items, "not answered" words in the tally, See results focus after a retry; scoped .badge.muted rule
- [x] 2.3 Setup default focus on Start exam (keep autoFocus) and results Tab order checked

## 3. Docs and tests

- [x] 3.1 shortcuts.ts EXAM block: review keys and Esc in the confirmation
- [x] 3.2 Tests in Exam.test.tsx and ExamMarking.test.tsx for every new scenario (setup focus is covered in Exam.test.tsx; existing e2e exam flows unchanged)
- [x] 3.3 npm test, typecheck, lint, e2e; read the affected exam screenshots
