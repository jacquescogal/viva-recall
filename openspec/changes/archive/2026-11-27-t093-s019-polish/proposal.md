# Proposal

## Why

Three small leftovers from the S-019 reviews. On the Settings page, pressing Save settings again while a field still
holds an invalid value said nothing new to a screen reader (the status got the same text in one batched update), and
the refusal was shown twice: in the status and again in an error notice. Test connections was fixed the same way in
T-082. Two internal gaps remain too: the leech settings pin only holds for synchronous work, but nothing stopped an
async callback; and the card page kept the "open the repair chat" request of the previous card when another card was
opened on the same screen.

## What Changes

- Save settings refused for an invalid field empties its status first (flushed), then sets the refusal, so a repeated
  refusal is announced again; it no longer throws, so the status is the refusal's only notice. A save that fails for
  another reason (an IPC error) still shows its one error notice beside the status, as before.
- `pinnedLeech(...).pin` and `withPinned` are typed so a callback returning a promise fails to type-check
  (`SyncOnly<T>`), with a comment saying the pin lasts only for synchronous work. A type test with
  `@ts-expect-error` (in `src/main/services/leech.test.ts`, covered by `tsconfig.node.json`) guards it.
- The card page resets its pending repair request when the card id changes, from the new route's `openRepair`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `setup-wizard`: "Saving settings is announced" gains the repeated-refusal behaviour (announced again, shown once).

The leech pin typing and the card page reset are internal corrections with tests only; their user-visible behaviour
is already specified (`card-repair` "Fix with assistant for leech cards").

## Impact

- `src/renderer/src/screens/Setup.tsx`, `Setup.test.tsx`
- `src/main/domain/leech.ts`, `src/main/services/leech.test.ts`
- `src/renderer/src/screens/CardDetail.tsx` (two lines), `CardDetail.test.tsx`

## Assumptions

- "Exactly one ErrorNotice is shown" is read as the review finding it came from (T-082 r1 follow-up: "duplicate
  ErrorNotice"): the refusal is shown once, and that one notice is the status line, as Test connections already does.
  No `ErrorNotice` repeats it. A save that fails after being attempted still shows exactly one `ErrorNotice`.
- Opening another card on the card page takes that route's own `openRepair`: a stale request from the previous card
  is dropped, and a fresh request for the new card is honoured even if the previous card already used its own.
