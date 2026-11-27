# Design

## Context

T-059 added the keyboard foundation (`nothingFocused`, `useKey`, `useInlinePanel`); T-061 gave the rework chat an
`opener` prop and capture-phase Esc (`useChatFocus` in `Repair.tsx`). This change is the Author side only.

## Decisions

### Draft review focus (NotesDrafts)

A `refocus` request is stored with the action: the ids in list order at action time, the index of the first
affected draft, and the trigger element (from the click event). An effect run after `items` changes resolves it:

1. If focus is not on nothing in particular and not on the trigger, do nothing (the user moved on).
2. If the trigger is still connected and enabled (a draft that failed to save, Keep all with drafts left), focus it.
3. Otherwise the first id from the action-time order at or after the index that still exists (next draft), else
   the nearest before it, else the first draft, focused on its Question field.
4. No drafts left: Generate, or the Notes field when Generate is disabled.

Discard all targets Undo, Undo targets the first restored draft. Ids, not indices, so a Generate that appends drafts
while a save is in flight doesn't change the target.

### Option rows (McqOptionsEditor)

Removing row `i` sets the existing `focusId` to the id of the row that will be at `i` (or `i - 1` when `i` was last),
so the existing render-then-focus effect focuses it. The data change is still only `removeOption`. Generate records
whether focus was on Generate (or nothing) when it ran; when it ends, if focus is still lost or on Generate, it goes
to the first row that was empty and now has text, else "Fix with assistant" when the error offers it, else Generate.
This editor is shared with the card page's Options tab, which gets the same behaviour (an improvement, not a
requirement change there).

### Rework chat opener (Author)

`onFixQuestion` is called from the button's click handler, so `document.activeElement` there is the button (as the
card page does). Author keeps it in a ref and passes it as `opener`. The chat's capture-phase Esc already stops the
screen's session Esc; a test pins that.

## Risks / Trade-offs

- Moving focus on mouse use too: pressing Keep with the mouse also puts focus on the next draft. That keeps the
  rule simple and is harmless.
