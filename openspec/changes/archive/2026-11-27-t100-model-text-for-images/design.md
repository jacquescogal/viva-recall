# Design

## Context

`toModelText` (T-095, `src/shared/richText.ts`) already turns image references into `[Image: alt]` and leaves code
and maths as written. Card text reaches a model through a handful of prompt builders (`src/main/prompts/*`) and one
marker call site per path (`markWith` in `marking.ts`, which study, exam, run checks, regression and markability all
use, plus calibration's own `noul` call). A parallel fix branch edits `prompts/generator.ts`, `prompts/repair.ts`,
`services/repair.ts` and `services/appeals.ts`, so edits there stay small and additive.

## Goals / Non-Goals

**Goals:** no media hash reaches any model; prompts explain image descriptions and `$` maths; image-only answers
skip generation and are self-marked with a visible reason; accepting an agent rewrite keeps the card's images.

**Non-Goals:** sending image bytes to a model; changing the stored source text; restoring images in drafts that
notes-to-cards or option suggestions write (the learner reviews those drafts before saving).

## Decisions

- **Convert at the prompt builders and at `markWith`, not in each service.** Each builder (`generatorUserMessage`,
  `appealContext`, `repairContext`, `questionReworkContext`, `mcqOptionsUserMessage`, `notesCardsUserMessage`)
  applies `toModelText` to every card text field it embeds; `markWith` converts both state fields. This is one edit
  per model entry point, covers cloze cards (their stored question and answer are the derived text) and keeps the
  services that the parallel branch edits nearly untouched. Calibration's `collectSamples` converts the user-bank
  card question itself because it calls the marker directly. Alternative: convert in each service before calling the
  builder; rejected as more call sites to forget.
- **One shared note.** `src/main/prompts/modelText.ts` exports `MODEL_TEXT_NOTE` (the image and maths sentence) and
  `restoreImages`. Each system prompt includes the note as a paragraph starting "Card text:"; every prompt version is
  bumped (generator, appeal, repair, mcq, notes).
- **Image-only check in the queue.** `GenerationQueue.run` checks `isImageOnly(card.answer)` (at least one image, and parsing finds no
  text, code, code block or maths beside it; bare formatting does not count) before calling the generator.
  If true, in one transaction it sets manual marking, sets status `ready` with `IMAGE_ANSWER_REASON` and schedules
  the card, and the job ends `done`. The reason lives in `status_reason`, which a ready card otherwise never has.
- **Card page.** `CardDetail` shows a neutral notice with `status_reason` when the card is ready, self-marked and has
  a reason. No new IPC or field.
- **Restore images in agent rewrites.** `restoreImages(text, sources)` maps each `[Image: alt]` / `[Image]` produced
  from an image node of `sources` (as `parse` reads them, so references in code or maths never count) back to its
  reference (first image with that description wins). `withImages` restores each field from its own sources only:
  `new_question` from the question (and an exam question), `new_answer` from the answer, `new_passage` from the cloze
  note's passage. The repair service applies it right after parsing options (before the passage checks), the
  question rework turn to its options, and the appeal service to the proposal, so what is stored and applied already
  holds the references.
- **Old checks on an image-only answer.** `selfMarked` also clears the active check set (`setActiveCheckSet(id,
  null)`), so unticking manual marking queues the card again rather than trusting checks for its earlier text.

## Risks / Trade-offs

- [The learner types an answer that looks like an image reference] → it is converted too; the marker sees a
  description, which is harmless.
- [Two images share one alt] → a description restores to the first; prompts and design accept this, alts are
  usually distinct.
- [Auto-manual card later gets a text answer] → stays self-marked until the learner unticks manual marking
  (recorded as an assumption in the proposal).
- [Merge conflict on GENERATOR_PROMPT_VERSION with the fix branch] → expected; the lead resolves it.
