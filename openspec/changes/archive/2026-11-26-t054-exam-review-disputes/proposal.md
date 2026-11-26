# Proposal

## Why

Exam marks can be wrong in the same ways study marks can, but today an exam's results are final: the exam-mode spec says they "SHALL NOT be open to appeals", so a bad check found in an exam can't be fixed from there. The user decided exam results should be disputable, from a review of the exam's questions after the score, and that a dispute should fix the card as it does in study (R-021).

## What Changes

- **BREAKING (spec)**: reverses the exam-mode rule "Exam results SHALL NOT be open to appeals". Exams still never touch marks, FSRS or the review log.
- After the results, a **Review questions** mode steps through every question again on the exam question screen, with the T-052 navigator, showing the learner's answer, the verdict (and reason) and the correct answer.
- A marked free-text exam answer shows **Dispute**, which opens the existing appeal chat with the exam answer as the disputed answer (same seven outcomes, structured proposal, confirmation, regression-bank gate). Multiple-choice and unanswered questions are not disputable.
- Confirming an exam appeal applies check and card fixes to the card exactly as in study, and the disputed exam answer joins the card's regression bank.
- A changed verdict updates that exam question's mark and the exam's score, shown as adjusted ("8 / 10 · adjusted") on the results and the past exams list. It changes no FSRS state and no review log.
- Other answers in past exams keep the marks they got against their check set; only disputed answers change.
- Exam marking also stores each free-text answer's check results, so the appeal agent sees the probabilities and bands it sees in study.
- Carry-overs from T-053: marking errors that fail to record still report progress and never leave a row "marking…"; reading or flagging an exam inside the 5-second grace window no longer finishes it early; the marker limiter is strictly first come, first served.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `exam-mode`: exams become disputable (Exams do not affect study), review mode after the results, adjusted scores on results and the past exams list, check results stored with marks, the time-limit read rule respects the grace window.
- `grade-appeals`: an appeal can be opened on a marked free-text exam answer; a changed verdict on an exam answer updates the exam instead of FSRS.

## Impact

- DB: migration 13 rebuilds `appeals` (mark_id nullable, plus exam_id/exam_position) and adds `results_json` and `adjusted_from` to `exam_answers`.
- Main: `repo.ts` (exam appeal rows, verdict override + rescore, card deletion), `appeals.ts` (exam subject), `exam.ts` (results, adjusted, carry-overs), `ipc.ts` + `shared/ipc.ts` (`appeals:openExam`, `appeals:context` shape), `shared/types.ts`, and the appeal prompt's input type.
- Renderer: `Exam.tsx` (review and appeal phases), `ExamResults.tsx` (Review questions, adjusted), `Appeal.tsx` (exam label), `styles.css`.
- e2e: a review-mode screenshot with the Dispute action.

## Assumptions

- "Adjusted" means at least one answer's verdict was changed by an appeal. Each exam answer stores the verdict it had before its first changing dispute (`adjusted_from`); if a later appeal restores that verdict, the answer is no longer adjusted.
- A changed verdict replaces the answer's reason with the appeal's explanation. An appeal that keeps the verdict (e.g. `learner_wrong`) leaves the answer's mark and reason as they were.
- When an exam appeal saves a new check-set version, the disputed answer's check set becomes that version (it was decided against it); other exam answers keep theirs.
- An unanswered question has no learner answer to argue about, so it is not disputable, like multiple choice. A question whose card was deleted is not disputable either (there is no card to fix).
- Disputing an exam answer that already has an open appeal reopens that appeal instead of starting a second one.
- An exam answer marked `unsure` is disputable; its final verdict (correct or wrong) counts as adjusted.
- Older exam answers marked before check results were stored are disputable with no check results shown to the agent ("no checks were run"-style notice).
