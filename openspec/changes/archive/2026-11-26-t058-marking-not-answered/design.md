# Design

## Context

`ExamMarkingView` derives each row's state with `markState(result)`: a verdict, else "marking" or "failed". Finishing an exam records unanswered questions as `wrong` with the reason "not answered" and no learner answer, so they read as ✗. The progress uses the exam size as its total. The e2e exam (`examChecks` in `e2e/run.mjs`) starts a 3-question exam over all decks, so its question kinds are random.

## Goals / Non-Goals

**Goals:** a distinct not-answered state on the marking screen; progress out of answered questions; deterministic e2e exam counts; a stable "exam-marked" shot.

**Non-Goals:** any change to scoring, stored verdicts or IPC; any results-screen change beyond the not-answered badge; changing the marking limiter (it is already FIFO; only the spec and a test pin it).

## Decisions

- **State from `learner_answer === null`.** `markState` returns `not_answered` first, before the verdict. Alternatives: the `answered` flag (equivalent today) or matching the reason text (brittle). The stored verdict stays `wrong`, so scoring is untouched.
- **Glyph and style.** `–` with class `muted` (muted colour, normal weight) and `settled`, so it animates in like other marks and the reduced-motion rule covers it. aria-label "not answered"; tally item aria-label "N not answered".
- **Progress.** `answered = results.length - notAnswered`; `marked = answered - marking - failed`; bar `done=marked`, `total=answered`, text "`marked` of `answered` answers marked". With nothing answered the bar is empty (SessionProgress handles total 0).
- **No answers.** With `answered === 0` the text (and value text) is "No answers to mark" rather than "0 of 0 answers marked"; nothing is marking, so See results is enabled.
- **Results and review.** `ExamResults.tsx` shows one `MarkBadge` in both the results list and review mode: `badge muted` "not answered" when `learner_answer === null`, else the verdict badge or "not marked". The score text and disputability (unanswered answers are already not disputable) are unchanged.
- **Tally.** ✓ and ✗ always; ?, ! and – only when non-zero, in that order (correct, wrong, unsure, not answered, failed).
- **e2e deck.** A top-level "Exam practice" deck in `e2e/fixture.json` with 1 MCQ and 2 free-text cards (fixture free-text cards get a generated check set), no review history and due months ahead. `examChecks` chooses it in the Decks picker; a 3-question exam therefore always has 1 MCQ and 2 free-text questions, and the checks assert 2 "marking…", 1 settled, and exactly 2 marker calls. The free-text answer "The nucleus." is right for one card and wrong for the other, so the tally shows both marks. The multiple-choice answer picks the "Na" option by name (options are shuffled), so the final tally is exactly ✓ 2, ✗ 1.
- **Not-answered coverage.** After the review checks, a second 3-question exam on the same deck saves only the MCQ answer and submits; the screen must show 2 "not answered" marks, "1 of 1 answers marked", a "2 not answered" tally item, and make no marker call. Shot "exam-not-answered". Alternative (leave a question unanswered in the main flow) would drop the exact "1 MCQ and 2 free-text marked" counts.
- **Stable shot.** Before "exam-marked", wait in the page until every settled mark's `animationend` has fired (or its animation is no longer running, via `getAnimations()`) and the progress fill's `transitionend` has fired or no transition is running.

## Risks / Trade-offs

- [The fill's transition may have ended before the wait starts, so `transitionend` never comes] → the wait resolves at once when `getAnimations()` shows nothing running, with a timeout fallback.
- [The new deck shows in Library shots] → it lists between "Biology" and "Solar System"; its names avoid the deck-panel card-search queries so those checks are unchanged. The atom card's answer mentions the nucleus, so the Library "nucleus" search (shot "library-search") now expects 2 cards.
- [The not-answered exam runs after the first one's results] → it returns to setup with the results' Back button and adds no marker call, so the run's total marker count is unchanged apart from the first exam's 2.
