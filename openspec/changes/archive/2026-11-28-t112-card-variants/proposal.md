# Proposal

## Why

R-041: a learner who sees the exact same question every time can end up recognising its wording instead of recalling
the answer. A free-text card may carry up to two reworded questions that ask for exactly the same answer. This step
stores them, makes them (when the card is written, or on demand from the card page) and keeps them honest when the
card is edited. The study screen and the card page controls come in later steps; this one builds the data, the model
prompt, the service and the IPC.

## What Changes

- **Storage (migration 24)**: a `card_variants` table (card, text, prompt version, the question and answer it was
  written for, stale flag with a reason, created time); `cards.use_variants` (default on) and `cards.variant_error`
  (why the last writing-time attempt made none); `generation_jobs.variants` (the job also makes reworded questions).
- **Prompt** `src/main/prompts/variants.ts`, versioned: write 1 or 2 rewordings that ask for exactly the same answer,
  add no facts and do not give the answer away; plus a one-call recheck prompt that says whether an old rewording
  still asks for the current answer.
- **Validation**: each rewording must differ from the original question, from the card's other reworded questions and
  from each other (ignoring letter case and spacing), be within a length bound, not contain the answer text, and use
  no image the question does not have. An invalid reply gets one repair retry with the errors.
- **VariantService** using the generator agent: `list`, `generate(cardId, n)` (fills up to the free slots of TWO per
  card, free-text only, refusing with a readable message otherwise), `recheck(variantId)` (deterministic checks plus
  one generator call; clears stale or keeps it stale with the reason), `delete(variantId)`, `setUseVariants(cardId,
  on)`.
- **Writing time**: `cards:create` takes an optional options object `{ variants: true }`. The card's existing
  generation job then makes two reworded questions with one extra generator call after its checks are ready. A
  failure there never fails the card; it is recorded on the card for the card page.
- **Self-marked cards** (`{ manual: true, variants: true }`) queue no check job; their reworded questions are written by
  one background generator call on its own.
- **One request at a time per card**: a second request while one is running (or while the writing-time job will
  write them) is refused before any model call; `variants:inProgress` tells the card page.
- **Near-duplicates**: wording is compared as word lists (case, spacing, punctuation and hyphenation ignored), and one
  added or removed filler word does not count as a rewording.
- **Staleness**: changing a card's question or answer (edit, appeal clarification, repair) marks its reworded
  questions stale; they are kept, never asked, until rechecked or regenerated.
- **IPC**: `variants:list`, `variants:inProgress`, `variants:generate`, `variants:recheck`, `variants:delete`, `variants:setUse`; older
  `cards:create` calls are unchanged. The e2e generator stub answers the variant and recheck prompts.
- No deck setting and no other background model calls.

## Capabilities

### New Capabilities

- `question-variants`: reworded questions of a free-text card: storage, limits, validation, generation on demand,
  staleness, recheck, delete and the per-card toggle.

### Modified Capabilities

- `card-authoring`: creating a card can ask its generation job to also write reworded questions.

## Impact

- `src/main/db/migrations.ts`, `src/main/db/repo.ts`, `src/main/prompts/variants.ts`, `src/main/services/variants.ts`,
  `src/main/services/generation.ts`, `src/main/services/cards.ts`, `src/main/context.ts`, `src/shared/types.ts`,
  `src/shared/ipc.ts`, `src/main/ipc.ts`, `src/main/e2e/stubs.ts`, tests.
- Cost: one generator call per writing-time request (only when asked), one per on-demand generate (plus at most one
  repair retry each), one per recheck. Nothing runs in the background unasked.

## Assumptions

- Stale reworded questions keep their slot but do not count against it when making new ones: generating fills the
  free slots of fresh ones and deletes the oldest stale ones to stay within two ("regenerated").
- "Use reworded questions" is stored per card, defaults on, and is switched on again whenever new reworded questions
  are made; it only has an effect while the card has a fresh one.
- Writing-time reworded questions are made once the checks are saved and assessed, whatever the outcome (ready or
  needs attention), and also for an image-only answer; not when generating the checks failed. A failed check job
  that is retried does not make them again (the user can ask on the card page).
- Length bound: at least 3 characters and at most the larger of 200 and twice the question's length (never more than
  2,000).
- The "contains the answer" test compares whole words, ignoring case and spacing; it is skipped when the original
  question already contains the answer.
- Recheck of a reworded question that is not stale is refused (no model call). The recheck reply gets no repair retry
  (it is one call); an unreadable reply leaves the question stale and says so.
- Duplicating a card does not copy its reworded questions.
- A self-marked card's reworded questions are written by a light in-memory background call (no job row), so closing
  the app before it returns means none are made.
- The filler words are a fixed short list (articles and words like "really", "just", "then"); a change of one
  non-filler word still counts as a rewording here (the model is told to do more, and the recheck prompt judges sense).
- The generation job is marked done before its reworded questions are written, so closing the app during that one
  call never re-runs the check generation; the reworded questions are then not made (the user can ask on the card
  page).
