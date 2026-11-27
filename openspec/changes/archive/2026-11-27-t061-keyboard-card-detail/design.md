# Design

## Context

T-059 laid the keyboard foundation: `useInlinePanel` (focus into a panel, Esc closes, focus back to the trigger),
`nothingFocused`, `useKey`, and per-screen blocks in `shortcuts.ts`. The card page (`CardDetail.tsx`) and the
repair chats (`Repair.tsx`) predate it.

## Decisions

### Tabs: ARIA tab list, activation follows focus

`role="tablist"` with `role="tab"` buttons (`aria-selected`, `aria-controls`, roving `tabIndex`) and one
`role="tabpanel"` labelled by the selected tab. ← / → (wrapping), Home and End select and focus in one step, the
same as the segmented radio bars, because every panel is cheap to show and nothing is lost by passing through.
The key handler stops propagation so arrow keys never reach screen shortcuts. The `.tabs button` class and its
ring are unchanged, so the T-059 e2e ring check still Tabs onto the selected tab.

### Action panels

One `useInlinePanel` per panel (move, duplicate, delete-confirm wrapper). Triggers stay enabled with
`aria-expanded`; pressing the open panel's trigger closes it.

The Move panel's `DeckPicker autoOpen` focuses its search in a child effect that runs before the page's own
effects, so `useInlinePanel` would remember the search box as the trigger. The page therefore also remembers the
trigger when a panel is opened (the clicked button) and, when the panel closes with focus on the body, focuses it.
`DeckPicker` consumes Enter/Esc in its list (stopPropagation), and closing the list unmounts its focused search
box, so a capture-phase key handler on each panel handles that locally: Esc in the Move list closes the panel;
Enter/Esc in the Duplicate list (or a failed move) puts focus on the panel's deck button on the next frame if focus
fell to the body. `DeckPicker` itself is shared and not changed.

### Back from an appeal

The History Dispute and Appeals Open buttons store `{cardId, tab, row}` in a module variable before navigating.
When the card page reopens on the same card and tab and the row's button is rendered, it is focused once (only if
nothing in particular has focus) and the memo is cleared; any other card page mount clears it. This avoids changing
`Route` in `App.tsx` and anything in `Appeal.tsx`, which parallel tasks own. A `focus` field on the route would be
the cleaner long-term home.

### Repair chats

A small `useChatFocus` hook in `Repair.tsx`, shared by both chats:
- remembers the opener (an `opener` prop, else the focused element at mount; the card page passes the button
  captured at click time because the multiple-choice "Fix with assistant" disables itself while the chat is open);
- focuses the reply box when it appears or a turn ends, if focus is in the chat, on the opener (first time only)
  or on nothing in particular;
- Esc (window capture phase, so it wins over Write cards' Esc, which then sees `defaultPrevented`) closes the chat
  when focus is in it, on the opener or on nothing in particular;
- on unmount, focuses the opener if focus was lost and the opener is still connected and enabled.
`useInlinePanel` is not used for the chats: its first-field focus would land on Close, which renders before the
reply box (the T-059 caveat).

### Edit forms

`EditCard` gets the Write cards Enter rules on its textareas (held Enter blocked, Shift+Enter newline, IME
ignored through `keyAction`). `McqEditCard` moves Enter in Question to the first option through the
`McqOptionsEditor` handle and passes `onSubmit` for its Enter-to-save rule.

## Risks / Trade-offs

- The appeal memo is module state; a stale entry could only apply to the same card and tab, and is consumed or
  cleared on the next card page mount.
- Esc in a chat on Write cards closes the chat instead of ending the session; that is the intended priority.
