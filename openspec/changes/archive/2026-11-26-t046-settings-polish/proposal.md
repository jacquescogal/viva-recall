## Why

The S-012 end-to-end screenshots showed three visual inconsistencies: the
Settings page's selects ("Preset", "API type", ...) render as plain browser
dropdowns unlike the app's other inputs, Settings' radio and checkbox labels
are larger than the same kind of labels on other screens, and keyboard focus on
a round radio draws a square ring around it.

## What Changes

- Style every `<select>` like the app's text inputs (border, radius, padding,
  token colours in light and dark) with a custom chevron drawn from the colour
  tokens, so it follows the theme.
- Settings' marker radios and "Use the same settings for all agents" checkbox
  use the shared inline-label style (13px) instead of an inline 14px override,
  matching other screens.
- Radios and checkboxes show a focus ring only on keyboard focus, and it follows
  the control's shape (round for radios, so radios are drawn with token colours
  instead of the native glyph, whose ring Chromium always squares); the segmented theme control keeps its
  rounded ring. Rings use the accent token (at least 3:1 against the panel and
  page backgrounds in both themes).
- e2e: one extra screenshot of a keyboard-focused radio on Write cards.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `appearance`: adds requirements for styled selects and shape-following focus
  rings on radios and segmented options.
- `setup-wizard`: adds a requirement that Settings' text size matches other
  screens.

## Impact

- `src/renderer/src/styles.css` (form controls / focus block)
- `src/renderer/src/screens/Setup.tsx` (labels use `className="inline"`)
- `e2e/run.mjs` (one focused-radio shot), README e2e paragraph

## Assumptions

- "Body text matches other screens" is met by using the shared `label.inline`
  style (13px) for Settings' radio/checkbox labels; the 14px inline override was
  the only Settings-specific size rule. Paragraph text was already 14px, as on
  other screens.
- Checkbox focus rings also move to `:focus-visible` with an offset rounded ring,
  since they shared the same square outline rule; this is a focus-styling change
  only.
- Mouse clicks on radios no longer draw a ring (`:focus-visible` only), which is
  the browser's normal behaviour for keyboard-only rings.
