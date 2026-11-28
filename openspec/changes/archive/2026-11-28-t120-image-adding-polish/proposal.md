# Proposal

## Why

Adding an image to a field is asynchronous, and a few edges of that wait are rough. When the add finishes the field
takes focus back even if the user has since Tabbed to another control. "Adding image…" stays on screen when the
target field has gone (for example after switching card type). Submit can save the card while the image is still
on its way, so the image is lost from the saved card. A second paste during an add is dropped without a word. And
a card image whose file failed to load once stays a "Missing image" placeholder in that place even after the file
is stored again.

## What Changes

- When an image add finishes, focus moves into the field (caret after the reference) only if focus is still in
  that field or on Insert image…, or on the page body (nothing focused) when focus went nowhere else during the add
  (so a control the user moved to that is then removed does not hand focus back to the field). Anywhere else, focus is left where the user
  put it; the reference is still inserted and the caret placed in the field for when the user comes back.
- If the target field is gone when the add finishes, nothing is inserted and "Adding image…" is cleared.
- While an add is pending, the editor's save control (Submit on Write cards, Save and regenerate / Save on the card
  page editors) is disabled with `aria-disabled`, so it stays focusable and focus stays on it; pressing it, or Enter
  from a field that would submit, does nothing until the add settles.
- A paste, drop or Insert image… during an add is ignored as before, and now announced politely in the image status
  line: "Still adding an image, so this one was ignored." Each ignored attempt is announced again.
- A card image that failed to load is tried again when it is shown again: when its reference changes to another
  image and back, or when the same image is stored again in this window.
- Write cards clears the "Saved as self-marked" status line as soon as a Submit starts, so a failed save never shows
  a stale success line next to its error (carry-over from the T-108 review).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `keyboard-navigation`: "Image controls by keyboard" modified so focus returns to the field after Insert image… only when
  the user has not moved it; new requirements "Image add leaves focus where the user moved it", "Save held while an
  image is being added" and "Image add status stays truthful".
- `card-media`: new requirement "Failed images are tried again".

## Impact

- `src/renderer/src/components/ImageInsert.tsx` (focus rule, cleared status, ignored-add announcement, Insert image…
  ref) and its tests.
- `src/renderer/src/components/MediaImage.tsx` (retry on re-show, stored-again notification) and its tests.
- `src/renderer/src/screens/Author.tsx` (Submit held while an add is pending; status cleared on submit start).
- `src/renderer/src/screens/cardEdit/EditCard.tsx`, `McqEditCard.tsx` (save held while an add is pending).
- No main-process, IPC, schema or model-call changes.

## Assumptions

- "Submit" in the acceptance criteria covers every editor that takes images: Write cards' Submit and the card page's
  Save and regenerate (free text) and Save (multiple choice). The card page editors live in `screens/cardEdit/`
  rather than `CardDetail.tsx`, so those two files are edited instead.
- The save control is held with `aria-disabled` (not `disabled`), as the app's other busy controls do, so a user
  who Tabs to it keeps focus there; it is not added to `canSubmit`, so Enter in Tags does not move focus to Question
  while an add is pending.
- Ignored Insert image… presses are announced with the same message as an ignored paste or drop.
- "Shown again" means the reference changes away and back, or the image is stored again (media:add or
  media:pickImage returning its hash) in this window; a placeholder is not retried on every unrelated re-render,
  which would retry in a loop.
- The self-marked status carry-over is a timing fix to existing card-authoring behaviour ("the next save that is not
  self-marked SHALL clear it" still holds); card-authoring is outside this task's capabilities, so it is covered by a
  test, not a spec delta.
- No new UI control is added, so the e2e keyboard walkthrough is not extended; it must stay green.
- The body counts as "not moved" when, during the add, focus was only ever in the target field, on Insert image… or on
  the body. Insert image… is included because focus starts there for a pick, and a native dialog may leave focus on
  the body when it closes.
