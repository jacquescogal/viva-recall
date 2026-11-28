# Design

## Context

T-112 added `card_variants` (with `stale`), `cards.use_variants` and the variants IPC, but nothing asks a reworded
question yet. Exams already snapshot `question` per exam answer, and both the exam marker and exam appeals read that
snapshot. Study marks call the marker with `card.question` and record no question.

## Decisions

- **Pure picker in `src/main/domain/variants.ts`.** `pickQuestion(card, variants, isFirstShowing, rng)` returns
  `{ question, variant }` (variant null = the original). It filters stale variants and variants of other cards itself,
  so callers can pass a card's full list. With `k` fresh variants it draws `floor(rng() * (k + 1))`: 0 is the
  original. It consumes no random number when the original is forced, so existing seeded tests (multiple-choice
  shuffles, exam sampling) keep their sequences.
- **First showing = never rated.** The FSRS state is New (0) or there is no schedule row. Read in one batched query
  (`repo.newCardIds`), with every card's variants in another (`repo.variantsFor`), both via `json_each` like
  `existingIds`.
- **The renderer carries the pick.** `StudyItem.variant?: { id, text }` is set by `StudyService.due` only when a
  reworded question is asked (absent = original, so existing fixtures and multiple-choice items are unchanged). The
  Study screen shows `item.variant?.text ?? item.card.question` and sends `item.variant?.id ?? null` as the fourth
  `study:submit` argument. A retry is a copy of the queue item, so it keeps the same wording with no extra state.
  Alternative considered: main remembers the pick per card; rejected as hidden state that a rebuilt queue would
  silently overwrite.
- **Submit resolves the variant from the database.** A variant of a different card is refused; a missing one (deleted
  mid-session) falls back to the card's question; a stale one is still used (the learner saw it).
  `MarkingService.markStudyAnswer` takes the question shown, gives it to the marker and stores it in
  `marks.question_shown`. Multiple-choice marks store the card's question.
- **Exams** call `pickQuestion` per sampled free-text card in `ExamService.start` and store the picked text in the
  existing `question` snapshot; nothing else in exams changes.
- **Appeals.** `Disputed.exam_question` becomes `question_shown` (exam: the snapshot; study: `mark.question_shown`).
  `appealContext` takes `questionShown` instead of `examQuestion`: for a study mark it is ignored when it equals the
  card's question (same prompt as before). When the shown question differs it says it may be a reworded version or an
  earlier wording and gives the card's question the checks were written for. The prompt version is bumped.
- **IPC tz carry-over.** `withTz` goes; `study:manualRate`/`selfRate` are plain tuples; `study:submit` is
  `[id, answer, ms, variantId | null]` with the last optional (a zod rest of at most one element).

## Risks / Trade-offs

- [A variant deleted between showing and submit is recorded as the original] → rare and harmless: marking uses the
  card's checks either way; documented as an assumption.
- [Appeal prompt wording changes for exam appeals with an edited question] → covered by updated prompt tests and a
  version bump.

## Migration Plan

Migration 26 adds the nullable `marks.question_shown` column. Old marks keep null; appeals fall back to the card's
question. No backfill.
