# Design

## Context

`StudyService.submit` marks answers and then always calls the scheduler. `MarkingService.markStudyAnswer` always inserts a mark. Exams must do neither. The pure pieces are already shared: `markWith` + `thresholdsOf` (marking.ts) for free text, `markChoice` + `shuffleOptions` (domain/mcq.ts) for multiple choice, and `Repo.studyDecks` for the deck selection.

## Goals / Non-Goals

**Goals:** storage, `ExamService` (start, answer, finish, list, get), IPC, and tests. The design supports a UI showing "question N of M" and a countdown.

**Non-Goals:** exam screens (T-013), appeals from exam results, and any change to study, marks, the FSRS schedule or the review log.

## Decisions

- **Separate tables, no marks.** Exam answers live in `exam_answers` and never in `marks`. This keeps exams out of statistics, appeals, history and calibration without filtering everywhere. The alternative, a flag on `marks`, would have needed every existing reader of marks to filter it out.
- **Marking without side effects.** `ExamService` takes the marker and profile factories (the same ones `MarkingService` gets in `AppContext`) and calls `markWith(marker, question, checkSet, answer, thresholdsOf(profile))` directly. Multiple choice uses `markChoice` on the snapshot. The service has no scheduler dependency at all, so there is nothing that could write to the schedule.
- **Snapshots per question.** At start, each `exam_answers` row stores position, card id, kind, question, answer key (the correct option text for multiple choice), the active check-set id (free text), the options with the correct index (multiple choice) and the shuffled display order. `card_id` and `check_set_id` have no foreign keys, so deleting a card leaves exam history intact. A free-text answer whose check set no longer exists is refused with a readable error.
- **Decks.** `decks_json` stores the user's selection as `{id, name}` pairs, with the name being the deck path at start time. An empty list means "all active decks". Deck resolution itself is `Repo.studyDecks`.
- **Sampling.** `Repo.examCandidates(deckIds)` returns eligible cards: ready, and either multiple choice or free text with automatic marking and an active check set. The service picks N with a partial Fisher–Yates shuffle using the injected `random`. The same `random` shuffles the options.
- **Clock.** `now: () => Date` is injected. The deadline is `started_at + time_limit_ms` and is returned as an ISO string, so the renderer can count down. The arrival time of an answer is read before any marker call, so slow marking can't push a timely answer past the deadline.
- **Answer replies.** `answer` returns one of: `recorded` (with answered count and size, but no verdict), `time_up` (the finished exam with results), or `marker_error` (the message, nothing recorded). A finished exam, an unknown position or an already answered question throws, so IPC returns an error.
- **Races.** Writing an answer is one conditional `UPDATE … WHERE answered_at IS NULL AND exam not finished`. If no row changes, the answer is refused. That covers a double submit and a finish that happens while a free-text answer is being marked. `finish` is idempotent: finishing a finished exam returns its results unchanged.
- **Read shape.** `ExamDetail` = summary (id, decks, size, time limit, started/finished, deadline, score, answered) + `questions` (position, card id, kind, text, choices, answered) + `results` (null until finished, then one entry per question with answer, key, verdict, reason, answer_ms). Keeping results null while the exam runs is how "no verdicts until the end" is enforced at the boundary.

## Risks / Trade-offs

- [Laya marker's `modelVersion()` is a network call at start] → only made when the sample has a free-text card, and the failure is readable.
- [Listing returns full details for every exam] → exam counts are small for a personal app. Pagination can come later without changing the shape.
- [An answer's thinking time comes from the renderer] → this is the same trust model as study, and it is validated as a non-negative integer.

## Migration Plan

Migration 8 only adds two new tables and an index, so existing data is untouched. To roll back, ignore the tables.
