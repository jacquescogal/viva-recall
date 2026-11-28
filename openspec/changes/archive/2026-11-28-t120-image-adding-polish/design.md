# Design

## Context

`useImageInsert` runs one add at a time (`working` ref, `busy` state) and, once the store answers, inserts the
reference and records a pending caret that a layout effect applies (focus plus selection) when the field shows the
new text. `MediaImage` remembers the one `src` that failed and shows a placeholder while the current `src` equals it.

## Goals / Non-Goals

**Goals:** the focus rule, cleared status, held save, ignored-add announcement and image retry from the proposal.

**Non-Goals:** queueing a second image; changing main-process media code; new controls or shortcuts.

## Decisions

- **Focus rule.** While an add is pending a document `focusin` listener records the last element that took focus
  (starting with what had focus as the add began). The caret effect focuses the field only when the active element
  is the field or the Insert image… button (a ref the hook returns and `ImageTools` attaches), or is the body and
  the last focused element was the field, the button or the body. A control that took focus and was then removed
  leaves focus on the body without a `focusin`, so it still counts as moved away. The selection is still set on the field either way; setting a selection
  on a blurred textarea does not move focus.
- **Field gone.** `insert` (and `pick` when no field exists) clears the status when the field is not found, so the
  status never sticks on "Adding image…".
- **Held save.** Editors read `images.busy`: the save button gets `aria-disabled={busy || undefined}` and the save
  paths (form submit, button click, Enter handlers) return early while busy. `busy` is not folded into `canSubmit`
  or the native `disabled`, so focus is never dropped from the button.
- **Announcing ignored adds.** The status is `{ text, n }`; `ImageTools` keys the live region's child on `n` so the
  same text is announced again. `work` sets the ignored message when called while working; the pending add's own
  result replaces it when it settles.
- **Retry.** `MediaImage` keeps `failed: string | null` plus the last `src` key; when the key changes during render
  (derived-state pattern) `failed` is reset, so the new key's first commit is the image. The key is `src` plus a
  per-hash "stored" counter read with `useSyncExternalStore` from a tiny module store; `ImageInsert` calls
  `mediaStored(hash)` after each successful add or pick. No extra IPC calls.

## Risks / Trade-offs

- An image still missing after a store notification fails again and shows the placeholder again: one extra request.
- The ignored message briefly replaces "Adding image…"; `aria-busy` on Insert image… and the held save still show
  the add is pending, and the final "Image added…" line follows.
