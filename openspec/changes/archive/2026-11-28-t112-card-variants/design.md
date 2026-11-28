# Design

## Data (migration 24 `card_variants`)

```sql
CREATE TABLE card_variants (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  source_question TEXT NOT NULL,
  source_answer TEXT NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  stale_reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX card_variants_card ON card_variants(card_id, created_at);
ALTER TABLE cards ADD COLUMN use_variants INTEGER NOT NULL DEFAULT 1;
ALTER TABLE cards ADD COLUMN variant_error TEXT;
ALTER TABLE generation_jobs ADD COLUMN variants INTEGER NOT NULL DEFAULT 0;
```

The request lives on the job row so it survives a restart (`resetInterruptedJobs` requeues the same row).
`Repo.deleteCard` deletes variants explicitly (the cascade also covers it). `Repo.updateCardText` marks variants stale
whose `source_question`/`source_answer` differ from the new text, in the same statement sequence, so every path that
edits text (edit, appeal clarification, repair fixes) is covered without touching each caller.

## Prompt (`src/main/prompts/variants.ts`)

`VARIANTS_PROMPT_VERSION`, `VARIANTS_SYSTEM`, `variantsUserMessage(question, answer, count, existing)`,
`variantsRepairMessage(errors)`, `VARIANT_RECHECK_SYSTEM`, `variantRecheckUserMessage(question, answer, variant)`.
Replies: `{ "variants": ["..."] }` and `{ "same_answer": true|false, "reason": "..." }`. Text goes through
`modelText` (images described); `[Image: …]` descriptions in a reply are restored to references with
`restoreImages(text, [question])`.

## Service (`src/main/services/variants.ts`)

`validateVariants(raw, { question, answer, count, others })` is pure and shared by generate and recheck
(`validateVariantText`). `writeVariants(llm, …)` does the call plus one repair retry, like `generateCheckSet`.

`VariantService(repo, llm, onChange)`:
- `generate(cardId, n = 2)`: refuses non-free cards and full cards before calling; after the call, in one transaction,
  deletes the oldest stale variants to keep the total within two, inserts the new ones (stale at once, with a reason,
  if the card's text changed during the call), sets `use_variants = 1`, clears `variant_error`.
- `afterChecks(cardId)`: writing-time entry used by the queue; catches every error into `variant_error`.
- `recheck(variantId)`, `delete(variantId)`, `setUseVariants(cardId, on)`, `list(cardId)`.

## Queue

`GenerationQueue.enqueue(cardId, { variants })` stores the flag on the job. Once the checks are saved and assessed
(or the image-only self-marked path ran), `run` marks the job done and then awaits
`deps.variants.afterChecks(cardId)`. Marking the job done first means a restart during that call never re-runs the
check generation (an unasked model call); the cost is that reworded questions interrupted by a restart are simply not
made. `afterChecks` never throws, so the card cannot fail because of it. `CardService.create(deck, q, a, tags,
{ variants })` passes the flag (`CreateCardOptions`, shared with T-108's `manual`); every other enqueue passes none.

Self-marked creates (`manual`) queue no job; with `variants` they call `GenerationQueue.writeVariantsOnly`, which
starts `afterChecks` in the background without generating checks.

## In-flight guard

`VariantService` keeps an in-memory set of cards with a running variant call. `inProgress(cardId)` is that set or a
queued/generating job with `variants = 1` (`Repo.hasPendingVariantJob`). `generate` refuses with `VariantBusyError`
before any model call; `afterChecks` treats that refusal as "someone else is making them" and records no error. A
change event is sent when a call starts and when it ends.

## Near-duplicates

`sameWording(a, b)` compares the word lists of the model-text views (letters and digits only, lowercased), so case,
spacing, punctuation and hyphenation are ignored, and also accepts as "the same" a list that differs by one inserted
word from `FILLER_WORDS`.

## IPC

`cards:create` gains a fifth tuple element `CreateCardOptions` `{ variants?: boolean }` (the same object T-108 adds `manual` to).
New channels: `variants:list [cardId]`, `variants:inProgress [cardId]`, `variants:generate [cardId, n?]`, `variants:recheck [variantId]`,
`variants:delete [variantId]`, `variants:setUse [cardId, on]` (returns the card). The preload is generic (no change).

## e2e stub

`StubLlm` answers the two variant prompts (recognised by their system prompt) deterministically: "In other words, …"
and "Put another way, …" prefixes on the question, and `same_answer: true` for a recheck; every other prompt still
fails as before.
