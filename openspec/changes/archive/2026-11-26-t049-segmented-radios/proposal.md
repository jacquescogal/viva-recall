## Why

Radio groups look different on every screen: round token-drawn radios on Write
cards, Setup, the deck delete dialog and the card page, and a segmented control
for the theme. Setup, the delete dialog and the card page radios also have no
shared `name`, so each radio is its own tab stop and the arrow keys don't move
between them (S-013 leftover). The chosen design is a segmented bar for every
radio group, like the Light / Dark / System control, with the selected segment
filled with the accent colour.

## What Changes

- One shared segmented radio-group component, used by every radio group:
  Write cards source (Write / From notes) and card type (Free text / Multiple
  choice), the From-notes draft type (Free text / Multiple choice / Mix), the
  Setup / Settings marker (Jev / Laya), the deck delete choices, the card
  page's Keep / Reset schedule, and the theme control.
- Each group is real native radio inputs sharing one `name`, visually hidden
  and covering the whole segment: one tab stop per group, arrow keys move the
  selection, keyboard-only focus ring on the focused segment.
- Selected segment filled with the accent colour (accent-ink text) in light and
  dark; disabled segments dimmed with a not-allowed cursor and unselectable.
- Labels wrap inside their segment; the deck delete choices (long sentences)
  stack vertically, with the target-deck picker below the bar.
- Forced colours: the selected segment is drawn with system Highlight /
  HighlightText and the focus ring uses Highlight.
- Remove the T-046 round radio drawing (`:where(input)[type='radio']` rules and
  the forced-colours `appearance: auto` for radios); checkbox focus rings stay.
- e2e: update the radio focus, theme input fill and forced-colours checks to
  the segmented markup; add a check and shot of the deck delete dialog
  (`library-deck-delete`) proving no choice label is clipped.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `appearance`: every radio group is a segmented bar (new requirement); the
  focus-ring, forced-colours and full-click-area requirements are updated for
  segmented bars instead of round radios.
- `deck-management`: the delete dialog's choices are shown in full, stacked,
  with the target-deck picker for the move choice.

## Impact

- New `src/renderer/src/components/Segmented.tsx` (+ test).
- `Author.tsx`, `NotesDrafts.tsx`, `Setup.tsx`, `DeckPane.tsx`,
  `CardDetail.tsx`, `ThemeControl.tsx` switch to it.
- `styles.css` form-controls block only (theme-control rules replaced by the
  shared segmented rules).
- `e2e/run.mjs` checks and one extra shot per theme; README e2e paragraph.

## Assumptions

- "Accent fill" means `--accent` background with `--accent-ink` text for the
  checked segment, replacing the theme control's former `--info-bg` fill.
- The delete dialog's deck picker can't live inside a segment, so it is shown
  below the bar, only while "Move" is selected (picking a deck no longer needs
  to switch the choice to Move). The move choice's label now names the action
  ("Move the cards to another deck, then delete the deck…").
- The deck delete choices always stack vertically (they are full sentences);
  other groups lay out in a row and wrap their labels when space is short.
- The card page's Keep / Reset schedule group and the Setup marker group get
  accessible group names ("Schedule", "Marker"); the delete dialog's is
  "Delete choice".
- Arrow keys inside a group stop propagating, as the theme control already did,
  so screen-level arrow shortcuts don't also fire.
- The Study / Exam multiple-choice options (buttons with `role="radio"`) are not
  radio inputs and are out of scope.
