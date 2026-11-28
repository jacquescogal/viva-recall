# Design

- `VariantService.recheck` checks `inProgress(card)` before any work that could pay. It adds the card to `inFlight`
  just before the generator call and removes it when the call returns or throws, sending a change event either way.
  Generate and recheck now share one guard, so a generate can no longer delete the stale variant a recheck is paying
  for.
- `validateVariantText` skips the whole-word answer test when the answer is one word of `SHORT_ANSWER_MAX` (2)
  characters or fewer. Such words match ordinary text ("a", "no"), and each rejection costs a call. The prompt still
  tells the model not to give the answer away.
- `GenerationQueue.writeVariantsOnly` now pushes onto an in-memory list. `pump` starts those calls while
  `inFlight jobs + running variant-only calls < concurrency`, then fills the remaining slots with jobs.
  `VariantService.wait(cardId)` marks a waiting card, so `inProgress` is true until its call starts (`afterChecks`
  clears it, and the call's own guard then holds it).
