## Why

Writing cards one at a time is slow when the learner already has notes. The learner asked to "paste notes … and have options to generate mcq or free text or a mix of both". Draft cards made from pasted notes, reviewed before saving, turn existing notes into cards quickly while keeping the learner in charge of what gets saved.

## What Changes

- Write cards gets a "From notes" view next to the usual one-card form: a large notes box, a type choice (Free text / Multiple choice / Mix) and Generate.
- The generator agent (the same client used for check sets and option suggestions) writes draft cards grounded only in the notes: free-text drafts have a question and answer; multiple-choice drafts have a question, the correct answer and wrong options, using the configured default option count (2–4 options in total).
- Drafts appear as an editable list. Each draft can be edited inline, kept or discarded; Keep all and Discard all act on the whole list. Nothing is saved until a draft is kept.
- Kept drafts go into the chosen deck through the existing create paths: free-text cards get checks generated in the background, multiple-choice cards save like hand-written ones.
- At most 20 drafts per run and at most 20,000 characters of notes, with short messages when either limit applies.
- The notes are tagged content in the prompt, with tag-like text neutralised so it cannot close the tag or act as an instruction.
- Generator output is validated; malformed output gets one repair retry, then a readable error with Retry. Generating shows progress and can be cancelled (the reply is ignored).
- New IPC channel `notes:generateCards` that returns drafts and saves nothing.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `card-authoring`: adds generating draft cards from pasted notes, reviewing them, and keeping or discarding them.
- `multiple-choice-cards`: adds the shape and checks of multiple-choice drafts made from notes.

## Impact

- `src/main/prompts/notesCards.ts` (new prompt), `src/main/prompts/repair.ts` (tag escaping generalised to other tag names).
- `src/main/services/notesCards.ts` (new generator call and output validation) with unit and live tests.
- `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/shared/types.ts`, `src/shared/notes.ts` (limits).
- `src/renderer/src/components/NotesDrafts.tsx` (new) and `src/renderer/src/screens/Author.tsx`, with component tests.

## Assumptions

- "Cancellable if cheap": Cancel stops waiting and ignores the reply; the generator request already sent is not aborted in the main process (the LLM client has no abort hook). Nothing is saved either way.
- Multiple-choice drafts always have exactly the configured default option count (answer included); the generator is asked for that many wrong options and a reply with a different number is repaired once, then reported as an error. The user can still edit option text before keeping.
- In Mix, a reply with two or more drafts must contain at least one of each kind; a single draft of either kind is accepted (short notes may support only one card).
- If the generator returns more than 20 drafts, the first 20 are shown with the message "Showing the first 20 drafts." rather than failing.
- A generator reply with no drafts is reported as "No cards could be made from these notes." with Retry.
- Drafts are kept into the deck chosen in the From notes view (the same deck picker as the one-card form). Kept cards join the session lists below the form like hand-written ones.
- Draft editing covers text only (question, answer, wrong options); adding or removing multiple-choice rows is left to Card detail after saving.
