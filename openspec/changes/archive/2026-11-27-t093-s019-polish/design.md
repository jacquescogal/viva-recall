# Design

## Context

Test connections (T-082) already refuses an invalid field by emptying its status region inside `flushSync`, then
setting the refusal, and returning without throwing. Save settings still threw, so `useAction` showed the message in
an `ErrorNotice` beside a status saying the same, and the clear-then-set was batched into one render.

## Goals / Non-Goals

**Goals:** re-announce a repeated Save settings refusal and show it once; make an async `pin` callback a compile error;
drop a stale `openRepair` when the card page shows another card.

**Non-Goals:** changing how real save failures are shown; making the pin async-aware; restructuring CardDetail (T-088
and T-092 edit it next, so the edit stays at two lines).

## Decisions

- **Save settings** mirrors Test connections exactly: `flushSync(() => setSaveStatus(''))`, then the refusal, then
  `return`. Real failures keep the try/catch that sets the status and rethrows, so they still show one `ErrorNotice`.
- **Pin typing**: `type SyncOnly<T> = T extends PromiseLike<unknown> ? never : T` and `pin: <T>(fn: () => SyncOnly<T>)
  => T`. TypeScript infers `T` through both branches of the conditional, so an async callback infers `T = Promise<…>`,
  whose return is then checked against `never` and fails. Synchronous callbacks infer `T` as before. `withPinned`
  takes the same parameter type so callers can't route an async callback around it. An alternative (an overload that
  returns `never` for promises) would compile and only fail at use, so it was not chosen.
- **Type test**: `@ts-expect-error` lines in `src/main/services/leech.test.ts`, which `tsconfig.node.json` includes
  (`src/main/**/*`), so `npm run typecheck` fails if the guard is removed (checked by temporarily making `SyncOnly<T>`
  an identity type: both directives become "unused").
- **Card page**: in the existing id-change effect (the `returnFor` block), set `pendingRepair.current = !!openRepair`.
  That effect is declared before the effect that consumes the request, so the new value is in place before the new
  card's data arrives.

## Risks / Trade-offs

- `SyncOnly<T>` also rejects a callback returning any thenable, which is intended: none of today's callers return one.
