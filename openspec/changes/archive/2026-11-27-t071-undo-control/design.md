# Design: Undo control and Ctrl/⌘+Z in Study

## Context

T-070 added the engine: `study:undo(logId)` marks the card's latest live review-log entry undone and restores the card's state before it; `StudyService.undo` refuses disputed marks, archived decks and anything but the latest live entry. This change adds the Study screen's side.

## Decisions

### Session undo stack (renderer, `Study.tsx`)

A `useRef` array of `{ logId, cardId, index, entries, requeued, disputed }`:

- `index`: the card's position in the session queue; `entries`: how many session-summary entries existed before this card's own; `requeued`: an Again outcome put a retry copy into the queue when the user moved on; `disputed`: the card's mark was disputed (an appeal was opened).
- Pushed when a rating is recorded: an auto-marked or multiple-choice submit with a log entry, a manual or self rating. "That was easy" replaces the top item's `logId` with the replacement entry `study:easy` returns (the Good entry is superseded and can no longer be undone).
- Opening an appeal marks the current card's item disputed, or pushes a disputed item with no `logId` when the card had no rating yet (an unsure mark). Such an item is a barrier: undo is disabled with "Undo stops at a disputed answer" and the stack is not walked past it. This is the human decision "Undo stops at a rating whose mark was disputed in the session", and it matches `StudyService.undo`'s own refusal.
- Cleared by `start` (a new session). Lost when the screen unmounts (leaving Study, or opening a missed card from the summary, which re-mounts Study with only the summary record). Undo is shown only while a session queue exists.

Why a stack in the renderer: the session's queue, retries and summary live only in the renderer; the main process knows nothing of sessions (local, solo app — no session store).

### What undo does

`undo` calls `study:undo(top.logId)`; only on success it pops the item and:

- **Current card, still on its result** (`top.index === i`): `reset()` back to the unanswered question; its summary entry has not been pushed yet.
- **A card already left** (`top.index < i`, or the summary): `entries` truncated to `top.entries`, so the card is listed once when the session ends again; if `requeued`, `unrequeue(queue, index)` (new, `studyQueue.ts`) removes the retry copy right after it (the first later copy of the same card with one more retry count — LIFO order guarantees it hasn't been answered); `i = top.index`; `reset()`; the summary record is cleared (`setSession(null)`) so the card screen shows again. A card between them that was answered but left unrated (a marker error or an unsure verdict waiting for a self-rating) just comes back in its turn; its mark stays in the card's history.
- The answer clock restarts (`shownAt`) and focus goes to the answer box or option list through the existing "fresh answer box" effect.
- Progress: the total is `queue.length`, so removing the retry shrinks it back; finished = `i + rated`.
- Summary, history, forecast: the summary's "Next due" refetches when a new session record is set (it depends on the record), the lobby refetches on Back (existing `lobbyVersion`), and undone entries are left out of all statistics by the engine. Nothing else to refresh.
- On a refused undo the error is shown under the control and nothing changes; the item stays on the stack.

### Control placement

A session tools row under the progress bar holds "Undo rating" with `<Kbd>Ctrl+Z</Kbd>` (⌘Z on macOS; disabled when there is nothing to undo, `aria-disabled` while a request is in flight) and, when disabled by a dispute, a short muted reason. It is outside the result action row, so ← → and the default-focus rules of that row are unchanged, and it is present on unanswered cards too. The row (`.study-session-tools`) is where later session-level actions can go. On the summary the same control sits next to Back via a new `actions` slot on `SessionSummaryView`; Back keeps the initial focus.

### Keyboard

`classifyKey` gains `'undo'`: the platform modifier (⌘ on macOS, Ctrl elsewhere, not both) + Z (key `z`/`Z` or code `KeyZ`), no Shift or Alt; held keys and IME composition already return null. Study handles it with `useKey` (suspended while a dialog is open) and ignores it when `isTypingTarget(document.activeElement)`, so the answer box keeps native text undo. It calls `preventDefault()` only when it acts.

### Electron default menu

No custom application menu exists, so Electron installs its default one, whose Edit > Undo has the CmdOrCtrl+Z accelerator and the `undo` role. Keyboard events reach the page first; the menu handles only keys the page leaves unhandled. So the page's keydown handler sees Ctrl/⌘+Z, and when it undoes a rating its `preventDefault()` keeps the menu's Undo from also running. In a text field the page leaves the key alone and native/menu text undo works as before — on macOS that menu role is what makes ⌘Z work in text fields at all, so replacing the menu or intercepting in `before-input-event` would be worse. The e2e walkthrough checks the default Edit > Undo item exists and that Ctrl+Z still undoes a rating, so a menu change that swallowed the key would fail it. `src/main/index.ts` is unchanged.

### Carry-overs

- `appealOutcome` takes `undone_at` and treats only entries neither superseded nor undone as live.
- `StudyService.selfRate` refuses a mark whose verdict isn't unsure ("only an unsure answer can be self-rated"), besides the existing refusal while the mark has a live rating.
- Card page Review log: the "Undone" badge gets a left margin; an undone row's "Due after" shows "—".
- `review-scheduling` replay requirement says "live (neither superseded nor undone)".

## Risks

- The stack is renderer memory only; that's intended (session scope).
- T-077 (limit re-sync) may change how the session queue is built; undo only removes the copy `requeue` inserted and restores the index, so it doesn't rely on the queue being unchanged otherwise.
