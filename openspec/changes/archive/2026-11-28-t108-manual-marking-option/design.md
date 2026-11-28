# Design

## Context

Import's manual mode already saves a free-text card in the self-marked state: `repo.createCard(..., { status:
'ready', manualMarking: true })` followed by `scheduler.ensureScheduled`, inside the import transaction, and the card
is never queued. Write cards calls `cards:create` (deck, question, answer, tags) which always queues.

## Goals / Non-Goals

**Goals:** a sticky Write cards checkbox that saves free-text cards self-marked in one transaction, reusing import's
manual path; an additive IPC change; keyboard reachable.

**Non-Goals:** From notes drafts, the card page toggle, persisting the checkbox across screen visits, multiple choice.

## Decisions

- **Options object, not a positional flag.** `CardService.create(deckId, q, a, tags = [], opts: CreateCardOptions =
  {})` with `CreateCardOptions = { manual?: boolean }` in `src/shared/types.ts`. The IPC schema adds a fifth tuple
  form `[id, q, a, tagList, createCardOptions]` to the existing union, so 3- and 4-argument calls still parse. A
  later flag (reworded variants) joins the same object without another positional argument. The zod object strips
  unknown keys rather than refusing them.
- **One manual-ready state.** A module constant `MANUAL_READY = { status: 'ready', manualMarking: true }` is used by
  both `import` (manual mode) and `create`, so both save the identical state; `create` then calls
  `ensureScheduled` in the same `repo.tx` and notifies the renderer with `onChange(card.id)` instead of enqueueing
  (enqueue is what notifies in the queued path).
- **Renderer call shape.** Author sends the options object only when it has something to say
  (`{ manual: true }`); otherwise it keeps the 4-argument call, so existing callers and tests are unchanged.
- **Sticky-option pattern.** A tiny `StickyOption` component (labelled checkbox, `label.inline`) and a
  `.write-sticky` wrapper that holds Tags and a row of sticky options. A later sticky option is one more
  `<StickyOption>` in that row. State lives in `AuthorScreen` next to `tagsText`, so it survives Submit and card type
  switches but not leaving the screen.
- **Flash.** A persistent `role="status"` line in the Submit row (rendered empty, so the live region exists before
  its text changes) that shows the self-marked message after such a save. The message is a child keyed by a save
  counter, so each self-marked save adds a new text node and is announced again even when the text is unchanged.

## Risks / Trade-offs

- Enter on the focused checkbox submits the form (implicit submission); the form's own guard (`canSubmit`) applies,
  matching Enter elsewhere on the form.
