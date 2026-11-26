## Context

T-046 drew every native radio from tokens (`:where(input)[type='radio']`,
`appearance: none`) with a round `:focus-visible` ring and an
`appearance: auto` forced-colours fallback. `ThemeControl` was already a
segmented control: invisible full-size native inputs inside labels, the checked
label filled with `--info-bg`. Other groups used plain `label.inline` radios;
Setup, DeckPane and CardDetail had no `name`, so each radio was its own tab stop.

## Goals / Non-Goals

**Goals:** one component and one style for every radio group; native keyboard
behaviour (one tab stop, arrows); accent fill; no clipped labels; usable in
forced colours.

**Non-Goals:** Study/Exam multiple-choice options (buttons with `role="radio"`),
checkboxes, any non-form-control styling.

## Decisions

- **`Segmented` component** (`components/Segmented.tsx`), generic over the value
  type: `name`, `label` (the group's accessible name), `value`, `options`
  (`{ value, label, disabled? }`), `onChange`, optional group `disabled`,
  `stacked` and `className`. It renders
  `div.segmented[role=radiogroup]` > `label.segment(.checked)(.disabled)` >
  `input[type=radio].segment-input` + `span`. Native inputs keep arrow keys,
  Space, the checked state and disabled skipping without custom key handling;
  the only key code is `stopPropagation` for arrows (moved from ThemeControl)
  so screen shortcuts don't also fire.
- **Hit area:** the input is absolutely positioned over the whole label with
  `opacity: 0` (as ThemeControl did), so clicks anywhere on the segment hit it.
- **Look:** the bar is an inline-flex rectangle with a `--line` border, 2px
  padding and gap (the theme control's shape); segments have 4px radius; the
  checked one is `--accent` / `--accent-ink`. Labels wrap
  (`overflow-wrap: anywhere`, `min-width: 0`) so nothing is clipped.
  `.segmented.stacked` switches to a column with left-aligned text. The theme
  control stretches its bar to the control's width.
- **Focus ring:** `label.segment:has(input:focus-visible)` gets a 2px accent
  outline offset 2px (position relative, z-index 1 so it paints over
  neighbours). Offset keeps it visible around an accent-filled segment; the
  accent is >= 3:1 against panel and page in both themes (as T-046 measured).
- **Disabled:** opacity 0.5 and `cursor: not-allowed`; the native `disabled`
  makes it unselectable and skipped by arrows.
- **Forced colours:** backgrounds are forced to Canvas, so the checked segment
  opts out (`forced-color-adjust: none`) and uses `Highlight` /
  `HighlightText`; the focus outline uses `Highlight`; disabled uses
  `GrayText`.
- **Removals:** the round radio drawing, the radio half of the focus-visible
  rule and the forced-colours radio rule go; checkbox focus rules stay. The old
  `.theme-options` rules are replaced by `.segmented` rules. The
  `input:not([type='radio'], …):focus` exclusion stays (it keeps text-input
  rings off the hidden inputs).
- **DeckPane:** two options stacked; the DeckPicker (with its own label) moves
  below the bar and shows only while Move is selected.

## Risks / Trade-offs

- An accent ring around an accent-filled segment relies on the 2px offset gap;
  acceptable and matches the earlier offset ring.
- Overlapping outline over a neighbouring segment by a few pixels while focused.

## Testing

Component test for `Segmented` (one tab stop, arrows, disabled); existing
Author / NotesDrafts / Setup / ThemeControl tests stay on role queries; Setup
and ThemeControl tests for the shared name/arrow keys; a DeckPane test for the
delete dialog (CardDetail's edit tab only passes options to the shared
component, so it relies on the `Segmented` test);
e2e checks for focus ring, hit area, forced colours and unclipped delete labels.
