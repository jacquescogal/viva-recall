# Proposal

## Why

Cards can now hold images (`![alt](media:<hash>)`) and maths (`$…$`, `$$…$$`) in their question and answer. The
marker and the agent models are text-only: a raw image reference shows them a meaningless hash, and an answer that
is only an image gives the generator nothing to write checks from. Every place card text reaches a model has to send
the model-text view instead (images as `[Image: alt]`, maths as its LaTeX source), and the prompts have to say how to
read it.

## What Changes

- The marker request's `question` (and `learner_answer`) is the model-text view: study marking, practice exam
  marking, run checks, the regression gate, the markability test and calibration samples taken from the user's bank.
- The generator, appeal agent, repair assistant, question rework chat, multiple-choice option suggestions and
  notes-to-cards receive the model-text view of every piece of card text they are given (question, answer key,
  exam question, options, notes). A cloze card's question and answer are the text derived from its passage, so they
  are converted the same way.
- Each of those prompts gains one note: images appear only as a description in the form `[Image: …]`, and maths is
  written in LaTeX between `$` signs. Each changed prompt's version is bumped; the generator's new version is
  recorded on every check set it writes.
- When an agent proposes a new question or answer that reuses an `[Image: …]` description from the card, the image
  reference is put back, so accepting a rewrite never drops the card's picture.
- A card whose answer has no text once its images are removed is not sent to the generator. It is switched to manual
  marking and made ready, with the reason "This answer is an image, so you mark it yourself", which the card page
  shows.

## Capabilities

### New Capabilities

### Modified Capabilities

- `answer-marking`: the marker sees images as descriptions, never as media hashes.
- `marking-checks`: model-facing prompts get the model-text view and the image and maths note with bumped versions;
  image-only answers skip generation and are self-marked with a reason.

## Impact

- `src/main/services/marking.ts`, `src/main/services/calibration.ts` (marker input).
- `src/main/prompts/*` (model text, prompt note, versions), new `src/main/prompts/modelText.ts`.
- `src/main/services/generation.ts` (image-only answers), `src/main/services/appeals.ts` and
  `src/main/services/repair.ts` (images put back into proposed text; small additive edits).
- `src/renderer/src/screens/CardDetail.tsx`: shows the reason on a ready, self-marked card.
- No schema or IPC changes.

## Assumptions

- "No text once its images are removed" means the answer, parsed as card text, holds no text, code or maths outside
  image references (formatting markers and whitespace alone do not count).
- A card switched to manual marking this way stays self-marked if its answer is later edited to include text; the
  learner can untick "Manual marking" on the card page to have checks generated. Automatically switching it back
  would need a stored flag the card table does not have.
- The learner's typed answer also goes through the model-text view before the marker sees it, so no media hash can
  reach the marker from either field.
- The image and maths note is added to every changed prompt (generator, appeal, repair, question rework, options,
  notes-to-cards), not only the generator and appeal prompts, because all of them now receive model text.
