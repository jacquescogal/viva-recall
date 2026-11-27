## Context

T-077 added the limit engine: `AppConfig.limits` (defaults 30/300, `config:save` keeps stored limits when a payload
omits them) and per-deck overrides `decks.new_per_day` / `reviews_per_day` set with `decks:setLimits` (null clears).
The renderer has no controls for either. The Library deck header already hosts one inline form at a time (Rename,
New subdeck, Move, Delete) through `InlineForm`, which wraps `useInlinePanel` (focus on open, Esc closes, focus back
to the trigger).

## Goals / Non-Goals

**Goals:** Settings fields for the defaults; a per-deck Study options form; a header line showing a deck's limits;
plain explanation of parent/subdeck behaviour; defaults defined once.

**Non-Goals:** showing the effective cap a parent imposes on a subdeck; any new IPC or storage; retention and other
per-deck scheduling options (a later task adds them to the same form).

## Decisions

- **Settings panel is its own component** (`LimitSettings`), controlled by `SetupScreen`: it reports
  `DailyLimits` when both fields are valid and `null` otherwise. `SetupScreen` refuses to save while it is `null`
  (the error is shown through the existing save status / error notice), so no silently different value is saved. It
  sits after Appearance so it doesn't share lines with the Backups panel landing after the disclosure panel.
- **Study options is another `DeckForm`** (`'options'`) rendered in the header's single form slot via `InlineForm`, so
  it shares the open/close/focus rules of the other deck forms. Each limit is a `Segmented` choice ("Use default (N)" /
  "Custom") plus a number field shown while Custom is chosen. The form is a generic "deck options" form with one
  fieldset per option, so retention can be added as another row.
- **Focus on open lands on the checked choice.** `useInlinePanel` focuses the first field, which for a radio group is
  its first radio even when the other one is checked. The form moves focus to the checked radio of that group on the
  next frame (only if focus is still on the unchecked one), so arrow keys start from the current choice.
- **Default limits reach the deck header as a prop** from `App` (its loaded config) through `LibraryScreen`; after
  Settings are saved, `App` reloads the config, so "Use default (N)" shows the new default.
- **`deckLimits(deck, defaults)`** in `deckPane.ts` gives each limit's value and source, and `limitsLine` the header
  text (null without an override); both are pure and unit-tested.
- **One definition of the defaults:** `DEFAULT_CONFIG.limits` in `config.ts` is `{ ...DEFAULT_LIMITS }` from
  `domain/limits.ts` (which imports nothing from config, so no cycle).

## Risks / Trade-offs

- The header line ignores a parent's tighter cap → the form and Settings text explain how parent limits apply.
- Both T-069 and this task edit Setup.tsx and the e2e Settings Tab walk → edits are kept to separate lines (panel
  after Appearance; the walk check names the new fields) so the merge stays mechanical.
