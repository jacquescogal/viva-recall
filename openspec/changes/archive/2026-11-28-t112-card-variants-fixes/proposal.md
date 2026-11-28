# Proposal

## Why

Review of t112-card-variants found two cost and correctness gaps. First, the reworded-question prompt told the model
never to use the answer's words, which forces it to paraphrase the subject whenever question and answer share words
("What do mitochondria produce?" / "Mitochondria produce ATP"). That breaks its own same-answer and no-new-facts
rules. Second, a recheck had no in-flight guard, so a double click paid twice and a concurrent generate could delete
the variant being rechecked. Some smaller gaps go with them: the restart promise was broader than what is built, an
unreadable recheck reply was unspecified, very short answers wasted both paid attempts, and bulk self-marked saves
fired their calls in parallel.

## What Changes

- Prompt (`variants-2026-11-28.2`): the answer rule now forbids the answer, words of it that the original question
  doesn't already use, and obvious synonyms of those. Words the question already uses may stay.
- Recheck uses the same per-card in-flight guard as generate: refused with "Already making reworded questions for
  this card." while either is running (or the writing-time job will make them), before any model call.
- An unreadable recheck reply leaves the reworded question stale and returns an error.
- A one-word answer of two characters or fewer ("No", "A", "4") is not looked for in reworded questions.
- Self-marked cards' reworded-question calls share the generation concurrency limit. While waiting they count as in
  progress. The request is lost if the app closes before the call returns.
- The writing-time request survives a restart only while the job is queued or generating its checks.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `question-variants`: one request at a time now covers recheck; recheck states the unreadable-reply outcome; the
  answer rule skips very short answers.
- `card-authoring`: narrowed restart promise; self-marked reworded questions share the concurrency limit and are lost
  on close.

## Impact

`src/main/prompts/variants.ts`, `src/main/services/variants.ts`, `src/main/services/generation.ts`, tests. No schema
or IPC change.

## Assumptions

- A recheck counts as "making reworded questions" for the guard, so the refusal message is the same one generate
  uses.
- Self-marked variant calls are started before queued jobs when a slot frees up. They take slots from the same
  `generationConcurrency` budget.
