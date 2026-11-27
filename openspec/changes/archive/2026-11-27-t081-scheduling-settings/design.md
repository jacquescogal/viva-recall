## Context

T-080 added `config.fsrs {desiredRetention, maximumInterval, enableFuzz}` (optional in the `config:save` schema; the
main process keeps the stored value when it is missing), `decks.desired_retention` and `decks:setRetention`. T-078
added Settings' Daily limits panel (`LimitSettings.tsx`) and the deck header's Study options form
(`DeckPane.tsx` `StudyOptionsForm`, one row per option). Settings is one form saved by Save settings; Test connections
saves it too before testing. The inheritance rule for deck retention lives in the repo's recursive CTE
(`deckRetentionForCard`).

## Goals / Non-Goals

**Goals:** one validation path for everything Settings saves; one number field component; the inheritance rule for
deck retention in one place (the repo), used by both the scheduler and the deck form.

**Non-Goals:** the workload estimate (T-082; a spot is left next to the retention field); weights or learning steps;
showing retention in the deck header line; rescheduling existing cards.

## Decisions

- **`NumberField` component** (`components/NumberField.tsx`): a whole-number `<input type="number">` with either a
  visible `<label>` or an `aria-label` (hidden label), and an inline error span tied with `aria-describedby` /
  `aria-invalid` whenever the caller passes an `error`. `parseWholeNumber(text, min, max)` is the shared parser;
  `parseDailyLimit` becomes a wrapper. `LimitField`, the Study options rows and the Scheduling fields all use it.
  Alternative: keep separate markup per place — that is what the T-078 review asked to remove.
- **SchedulingSettings** keeps its own text state (like `LimitSettings`) and reports `(settings | null, problem)`.
  Setup keeps a map of section → problem; Save settings and Test connections both check it before calling
  `persist`, so the two buttons can't disagree. Test connections reports "Connections not tested: <problem>".
- **Retention as a whole percent.** The field holds 70–97; the config stores percent / 100. Whole percents keep the
  field and error simple; finer precision is not a meaningful choice for a user.
- **Inheritance resolver.** `Repo.deckRetention(deckId)` walks up from a deck with the existing CTE and returns
  `{ value, deckId }` of the nearest override (or null); `deckRetentionForCard` now looks up the card's deck and calls
  it. `Repo.inheritedRetention(deckId)` = `deckRetention(parent)` (null for a top-level deck). The IPC handler
  `decks:inheritedRetention` adds the global fallback from the config: `{ value, from: deckId | null }`. The form
  fetches it when it opens, so a changed Settings default is shown without threading the config through the Library.
  Alternative: resolve in the renderer from the deck list — duplicates the rule the T-080 review asked to keep in one
  place.
- **Study options save** sends `decks:setLimits` then `decks:setRetention` (null for the inherited choice). Both are
  idempotent, so sending unchanged values is harmless and keeps the form simple.
- **Retention row while loading.** The row renders once the inherited value arrives (one fast local IPC call); the
  limit rows, which take focus, render at once, so focus on open is unaffected.

## Risks / Trade-offs

- [The retention row appears a moment after the form] → it is below the rows that take focus, and the call is local.
- [A config edited by hand to a fractional percent shows rounded] → saving Settings would round it; acceptable, and
  noted as an assumption.
