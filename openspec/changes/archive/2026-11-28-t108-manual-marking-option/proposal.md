# Proposal

## Why

Write cards has no way to save a card for self-marking: every free-text card is queued for check generation, and
can only be switched to manual marking afterwards from its card page. A user who already knows they will mark a set
of cards themselves pays for a generation run per card that they never use, and has to make a second trip to each
card.

## What Changes

- Write cards gains a "Mark these myself" checkbox beside the Tags field. Like Tags it is sticky: it stays as set
  after each Submit and across switching card type, until the user changes it or leaves the screen.
- The checkbox is shown in Free text mode only. Multiple-choice cards never generate checks, so it is hidden there
  and multiple-choice cards save exactly as before.
- With the box checked, a free-text Submit saves the card `ready`, with manual marking on and a schedule due now, in
  one transaction, with no generation job. This is the same saved state the manual mode of import gives a card.
- After such a save, Write cards announces (in a polite status line) that the card is self-marked, and the Free text
  hint says no checks are generated.
- `CardService.create` takes an optional options object `{ manual?: boolean }` after the tags. The `cards:create`
  IPC channel accepts that options object as an optional fifth argument. Calls with three or four arguments behave
  as before (queued for generation). The change is additive; the options object leaves room for later flags.
- The e2e keyboard walkthrough writes one self-marked card with the keyboard alone.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-authoring`: new requirement "Mark written cards for self-marking"; "Write cards hints" gains the hint shown
  while the box is checked.

## Impact

- `src/main/services/cards.ts` (create, shared manual-ready state with import), `src/shared/ipc.ts`,
  `src/main/ipc.ts`, `src/shared/types.ts` (the options type).
- `src/renderer/src/screens/Author.tsx`, a small reusable `StickyOption` checkbox component, styles.
- Tests: `src/main/services/createTags.test.ts`, `src/renderer/src/screens/Author.test.tsx`, `e2e/run.mjs`.
- No migration, no new dependency, no model calls (it removes one per self-marked card).

## Assumptions

- The task lists a `manual-marking` capability, but no such spec exists: manual marking is specified in
  `card-authoring` ("Manual marking toggle"). The new behaviour is added to `card-authoring` instead of creating a
  near-duplicate capability.
- The sticky state lives in the Write cards screen (like Tags) and is not persisted to settings: leaving the screen
  resets it to unchecked.
- From notes drafts are out of scope and keep saving cards queued for generation.
- The "flash" is a polite status line under the Submit row reading "Saved as self-marked: no checks will be
  generated." after a self-marked save, cleared by the next save that is not self-marked.
