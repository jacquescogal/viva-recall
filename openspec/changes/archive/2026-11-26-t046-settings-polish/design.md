## Context

`styles.css` already gives `input, textarea, select` a border, radius, padding and
token colours, but Chromium keeps the native select arrow (`appearance: auto`),
so selects look like platform dropdowns. All inputs, radios included, share
`input:focus { outline ...; outline-offset: -1px }`; on a 13px radio that draws a
square. Settings' radio/checkbox labels carry `style={{ fontSize: 14 }}`, while
every other screen uses `label.inline` (13px).

## Goals / Non-Goals

**Goals:** themed selects with a chevron; round keyboard-only focus rings on
radios; Settings label size in line with other screens.
**Non-Goals:** other layout changes. (Radios do get a token-coloured glyph; see Decisions.)

## Decisions

- **Chevron (a small down caret, like the deck picker's) from two linear gradients** coloured with `var(--muted)`. An SVG data
  URI can't read CSS variables, so it couldn't follow `light-dark()` tokens;
  gradients can. `appearance: none` plus `padding-right` makes room for it.
- **Radio/checkbox focus:** exclude them from the shared `:focus` outline and give
  them `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }`.
  The e2e shots showed that Chromium draws both outlines and box-shadows on a
  *native* radio as squares, whatever its `border-radius`. So radios are drawn
  with `appearance: none` at the native 13px size and UA margins: a `--muted`
  circle border, an `--accent` dot when checked, half opacity when disabled. The
  outline then follows `border-radius: 50%`. The selector is `:where(input)[type='radio']`,
  so it beats the base `input` rule but loses to component rules such as the
  theme control's invisible full-size inputs. Checkboxes stay native: they are
  square, so a square ring already follows their shape. Accent against panel/bg
  is about 5.6:1 in light (#2f5bea on #fff/#f7f7f5) and dark (#6d8dff on #1d2024/#15171a).
- **Segmented theme control** already uses an outline on a 4px-rounded label; keep
  it, which follows the shape.
- **Settings labels:** replace the inline style with `className="inline"`.
- **e2e:** on Write cards (From notes), click the Notes textarea and press Tab, so
  the checked "Free text" radio gets keyboard focus; assert `:focus-visible` and
  save `write-radio-focus`.

- **Forced colours:** `@media (forced-colors: active)` restores `appearance: auto`
  on radios and selects (dropping the gradient dot/caret and the caret padding) and
  makes the radio/checkbox focus ring `Highlight`, since forced-colours mode can
  drop background images.
- **Theme control inputs** get `width/height: 100%`: the radio rule's 13px size
  otherwise overrides `inset: 0` and shrinks their hit area.

## Risks / Trade-offs

- `.deck-state-control select` has tight padding; it gets extra right padding for
  the chevron. Minor width change on that select only.
