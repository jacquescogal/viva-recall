# Design

## Context

`ClozeEditCard` (in `CardDetail.tsx`) saves in two steps: `save` fetches `cards:previewCloze` for the form's passage
and either commits at once or opens the deletion dialog with the preview's removed gaps; the dialog's Confirm runs
`commit`, which reads `passage` and `extra` from the form state at that moment. The form can change between the two
steps (typing while the preview loads; a change to the passage while the dialog is open), so Confirm could save a
passage the dialog never described.

## Goals / Non-Goals

**Goals:** Confirm saves exactly what was previewed; the edit forms live in a `cardEdit/` module that later editor
work extends; the bulk tag panel uses the shared tag reader.

**Non-Goals:** Changing any form's look, wording, keys or focus handling (other than what the cloze fix needs);
moving the check editor, run/bank tabs, history, appeals or related cards out of `CardDetail.tsx`.

## Decisions

- **The preview is a snapshot.** `save` captures `{ passage, extra }` before fetching the preview. The pending
  confirmation state holds that snapshot plus the removed gaps (replacing the bare `removing` list), and `commit`
  takes the snapshot as its argument instead of reading form state. Alternative considered: re-preview on Confirm
  and compare; rejected, it adds a request and still leaves a window.
- **Dropping a stale preview.** A ref tracks the form's current passage and extra. After the preview arrives,
  `save` gives up if the form no longer equals the snapshot. An effect on `[passage, extra]` clears a pending
  confirmation whose snapshot no longer matches, which closes the dialog. Dropping silently (no message) keeps the
  form's live count line as the only feedback, consistent with editing in progress.
- **Module layout.** `screens/cardEdit/` with one form per file: `EditCard.tsx`, `ClozeEditCard.tsx` (plus
  `clozeSavedMessage`), `McqEditCard.tsx`, `CardTags.tsx` (plus `sameTagSet`), `common.ts` (the schedule choices
  and the `CardData` type the forms share) and `index.ts` re-exporting the public pieces. `CardDetail.tsx` imports
  from `./cardEdit`. Code moves verbatim apart from the cloze fix, so the diff of the move is reviewable.
- **Focus after this card's gap is deleted.** The card page already lands on the new card's heading when a related
  card link opens it, but only if nothing in particular has focus; here the closing dialog has put focus back on
  Save passage. The cloze save's redirect also marks the landing as allowed to take focus from inside the tab panel
  (and only from there, so focus the user moved elsewhere is left alone).
- **Bulk tag panel.** `TagPanel.submit` calls `readTagText(text, mode === 'remove' ? { max: Infinity } : {})` and
  shows `problem`; the "Type a tag" check for empty text stays. The messages were already the same text (both paths
  end in `normaliseTags`); this makes the panel follow the same reader so they cannot drift.

## Risks / Trade-offs

- [The move breaks an import path someone relies on] → Only `CardDetail.tsx` used the forms; `RegressionTable`,
  `RelatedCards` and the other exports stay in `CardDetail.tsx`.
- [Dropping a preview while typing looks like Save did nothing] → It only happens when the user types during the
  preview round trip or edits behind the dialog; pressing Save again works.
