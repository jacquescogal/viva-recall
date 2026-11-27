# Proposal

## Why

The user wants the whole app to work with only the keyboard. On a card's page the tab strip is a row of plain
buttons with no arrow keys, and Move, Duplicate, Delete and "Fix with assistant" disable themselves while their
panel or chat is open, so pressing one drops focus to the page body. Coming back from an appeal lands on the
heading instead of the row the user left, and the repair chats never put focus in their reply box.

## What Changes

- The card page's tabs become an ARIA tab list: one Tab stop (the selected tab), ← / → (wrapping), Home and End
  move and select at once, like the segmented bars; the content is a labelled tab panel.
- Move, Duplicate and Delete stay enabled while their panel is open (`aria-expanded`, a second press closes it).
  Opening a panel moves focus into it, Esc closes it and focus goes back to the button that opened it. Esc in the
  Move panel's open deck list closes the whole panel; choosing or closing the Duplicate deck list puts focus back
  on its deck button.
- Coming back from an appeal opened from the Appeals tab (or Dispute on Mark history) shows that tab with focus on
  the row's Transcript / Continue (or Dispute) button.
- The question/answer edit form uses the Write cards Enter keys (Enter in Question goes to Answer, Enter in Answer
  saves, Shift+Enter is a new line); the multiple-choice edit form's Enter in Question goes to the first option and
  the option rows' Enter can save.
- RepairChat and QuestionReworkChat put focus in the reply box when it appears and after each reply, Esc closes
  them and focus returns to the button that opened them; "Fix with assistant" on the card page stays enabled.
  After Apply, focus stays on that option's Apply button. No Ctrl/Cmd+Enter shortcut is added for Apply.
- Card page rows in the shortcuts help.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `keyboard-navigation`: ADDED "Card page tabs are a tab list", "Card page action panels keep focus",
  "Card page deck lists keep focus", "Card page options form uses the writing keys",
  "Card page focus after an appeal" and "Card page edit forms use the writing keys". Existing requirements are
  unchanged.
- `card-repair`: ADDED "Repair chats keep keyboard focus", "Esc closes a repair chat" and
  "Repair options are reachable without a shortcut".

## Impact

Renderer only: `screens/CardDetail.tsx`, `screens/Repair.tsx`, the CARD_PAGE block of `shortcuts.ts`, and their
component tests. No IPC, database or main-process change.

## Assumptions

- Esc in the card page's edit forms does nothing of its own (it does not discard edits or leave the page): on Write
  cards Esc ends a writing session, which has no counterpart here. Esc only closes an open panel or chat.
- The focus target for "back from an appeal" is remembered inside the card page module (card id, tab and row)
  rather than added to the `Route` type, so `App.tsx` and `Appeal.tsx` (owned by parallel tasks) are untouched. It
  is used once, only when the card page reopens on the same card and tab.
- Arrow keys wrap around the tab list (first ← goes to the last tab), as the native radio groups do.
- "Fix with assistant" on the card page keeps its "Assistant open" label while the chat is open; pressing it then
  moves focus into the chat's reply box.
- With a chat open, Esc pressed in the chat (or with nothing in particular focused) closes the chat and nothing
  else (on Write cards it no longer also ends the writing session).
