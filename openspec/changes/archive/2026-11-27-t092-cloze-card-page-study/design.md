# Design: cloze cards on the card page and in Study

## Context

The engine already has everything a cloze edit needs: `cards:previewCloze` (cards, filled passage, and with a note
id which ords saving adds, changes, keeps or removes), `cards:editCloze` (note id, passage, extra, keep schedule) and
`@shared/cloze` (`parseCloze` with gap offsets, `clozePassage`). The card page already loads the card's note
(`cards:getNote`) for Related cards and the reverse edit form. Write cards (T-091) has the gap key helpers in
`clozeDraft.ts` and its own caret-restoring gap handler in `Author.tsx`.

## Decisions

### One gap hook for both passage editors

`useGapShortcut(ref, setValue)` (in `src/renderer/src/useGapShortcut.ts`, beside `clozeDraft.ts`) returns a keydown
handler that returns true when it handled the key. It reads `clozeKey`, computes `insertGap`, and applies the edit as
one native text edit: it selects the replaced range and runs `document.execCommand('insertText', …)`, which Chromium
puts on the field's undo stack and reports as an ordinary input event (React's `onChange` sees it), then sets the
caret. Where `execCommand` is missing or refuses (jsdom), it falls back to `setValue(text)` and restores the caret in
a layout effect, as Author did. `setRangeText` was rejected: Chromium does not record it for undo.

`insertGap` gains `from`, `to` and `insert` (the replaced range and its replacement) so the hook can make the minimal
edit; `text`, `start` and `end` are unchanged.

### Shared gap highlighting

`components/ClozeText.tsx` renders a passage with every gap filled in, wrapping gaps of the given number in `<mark>`
(`parseCloze` offsets). An invalid passage (never saved, but defensive) renders as plain text. Used by the card page
and the Study result, with the extra below in a muted paragraph.

### Card page cloze form

`ClozeEditCard` (in `CardDetail.tsx`) holds passage and extra, starting from `note.fields`. Validity and problems come
from `clozeSummary` locally (instant, no IPC per keystroke for an invalid draft); while valid, the "Makes N cards"
line comes from `cards:previewCloze(passage, noteId)`, which also gives the removals. Save always asks for a fresh
preview first, so the dialog's count can't be stale: with removals it opens `Dialog` ("Delete N cards?"), otherwise
it saves straight away. After a save the fields are set to the saved (trimmed) note fields, and the page reloads the
card and note; if this card's ord was removed, the page navigates to the note's first remaining card (Library when
none remains, which cannot happen for a valid passage).

The Dialog keeps focus in itself, Esc cancels, and on close focus returns to what opened it (the Save button, or
Extra when Enter saved).

### Sibling tags from the note

`NoteDetail.cards[]` gains `tags` (sorted with `sortTags`, like `Card.tags`), read by `repo.getNote` with
`tagsOfCards`. The card page derives "the related cards have other tags" from the note it already loads and reloads
the note after saving tags, replacing one `cards:get` per sibling.

### Small T-091 carry-overs

- `clozeDraft.ts`'s header names the helpers as shared by every passage editor.
- `shortcuts.ts` exports `GAP_NEXT_KEYS`/`GAP_SAME_KEYS` (`MOD+Shift+C`, `MOD+Alt+Shift+C`); the Write cards and Card
  page blocks and the Passage placeholder (via `shortcutKeys`) all use them, so the label reads the same everywhere.
- `@shared/tags` gains `readTagText(text)` → `{ tags, problem }`; Author's inline check and its submit, and the card
  page tag field, take both from it.

## Risks

- `execCommand` is deprecated but still supported for editable text in Chromium (Electron); the fallback keeps the
  shortcut working if it ever goes, losing only undo.
