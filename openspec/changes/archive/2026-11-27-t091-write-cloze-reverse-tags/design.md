# Design: cloze, both-ways and tags on Write cards

## Form layout

Deck → Card type (Free text | Multiple choice | Cloze) → the card's fields → "Also make the reverse card" (Free text
only) → Tags → hint and Submit row. Tags sits after the card fields so the rapid loop (focus back in Question or
Passage) starts where the text goes, and Tags is reached with Tab when it needs changing.

Cloze mode replaces Question/Answer with Passage (textarea) and Extra (textarea, optional). Mode, the reverse
checkbox and the tags text are independent state, so switching card type keeps them.

## Gap shortcut

`src/renderer/src/clozeDraft.ts` holds pure helpers, tested on their own:

- `clozeKey(e, mac)`: `'next' | 'same' | null`. Mod (⌘ on macOS, Ctrl elsewhere, not both) + Shift + C, with Alt for
  `'same'`. Matches on `e.code === 'KeyC'` with an `e.key` fallback, because Alt/Option changes `e.key` on macOS
  (⌥⇧C types "Ç"). Held keys and IME composition are ignored.
- `highestGap(text)`: the highest `{{cN::` number, scanned with a regex so it works on a passage that doesn't parse
  yet (an empty gap the user is about to fill).
- `insertGap(text, start, end, mode)`: returns the new text and selection. Spaces at either end of the selection are
  left outside the gap; an empty selection inserts `{{cN::}}` with the caret inside, otherwise the caret goes after
  the closing braces, so typing continues the passage.

Author sets the passage state and stores the wanted selection in a ref; a layout effect applies it after the render,
so the caret lands correctly in the controlled textarea. (Native undo of the insertion is lost; acceptable.)

### Key clashes

Checked against: the app's keys (shortcuts.ts: `?`, Ctrl/⌘+1–9 sections, Ctrl/⌘+Z undo in Study, Ctrl/⌘+Enter
confirm in Dispute) and Electron's default application menu, which the app keeps (Undo ⌘Z, Redo ⇧⌘Z/Ctrl+Y, Cut,
Copy ⌘C, Paste, Paste and Match Style ⌥⇧⌘V, Select All, Reload ⌘R, Force Reload ⇧⌘R, Toggle Developer Tools ⌥⌘I /
Ctrl+Shift+I, Actual Size, Zoom In/Out, Full Screen, Minimize ⌘M, Close ⌘W, Hide ⌘H, Hide Others ⌥⌘H, Quit ⌘Q). Neither
Ctrl/⌘+Shift+C nor Ctrl/⌘+Alt+Shift+C is taken, so the task's keys are used as given. The handler calls
`preventDefault` so Chromium does nothing else with them.

## Submit

| Mode | Call |
| --- | --- |
| Free text | `cards:create [deck, q, a, tags]` |
| Free text + reverse | `cards:createReverse [deck, front, back, tags]` |
| Multiple choice | `cards:createMcq [deck, q, options, tags]` |
| Cloze | `cards:createCloze [deck, passage, extra, tags]` |

`create`, `createMcq` and `createReverse` gain an optional trailing `tags` (default `[]`), normalised before anything
is saved and written with `repo.insertCardTags` inside the same transaction as the card(s), as `createCloze` does.
Existing callers (From notes drafts, imports) pass nothing and behave as before. This keeps the edit to the shared
`cards.ts` additive (a default parameter and a few lines), and avoids a second `cards:setTags` call that could leave
an untagged card behind if it failed.

The renderer checks tags with `tagProblem(text.split(/\s+/))` for the inline message and sends `parseTags(text)`.

## Hints

Cloze mode reuses `McqHint` for errors: "Choose a deck" (no deck), the passage's `parseCloze` errors. A valid passage
shows "Makes N card(s)." in the same muted style as the other modes' hints.

## Keys

- Passage Enter: to Extra when Passage has text (like Question → Answer).
- Extra Enter: submit when everything is valid; otherwise focus Passage (the hint already names the problem).
- Tags Enter: submit when valid; otherwise focus the first field (Question/Passage). Prevents the form's implicit
  submission so the rules are the same everywhere.
- Esc: the screen's window handler already ends the session from any field.

## e2e

The keyboard walkthrough (after "Enter returns to writing") writes one both-ways card (Tab to the checkbox, Space,
Tab to Tags, type the tags, Enter) and one cloze card (Shift+Tab to the card type bar, arrow to Cloze, Tab to Passage,
type, Shift+Arrow to select a word, Ctrl+Shift+C, Enter, Enter). It checks the cards and their tags through
`cards:list`, then deletes them through IPC (setup, not a keyboard step) so the study flow afterwards sees the same
queue as before. It leaves Write cards in Cloze mode with the box checked and the tags filled; later steps don't use Write cards again.
Screenshots `write-reverse` and `write-cloze` are taken in the screen tour after `write-radio-focus`.
