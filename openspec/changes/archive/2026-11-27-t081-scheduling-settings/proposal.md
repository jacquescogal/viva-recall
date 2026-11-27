## Why

The scheduler already uses a desired retention, a maximum interval and fuzz, globally and with a per-deck retention
override, but nothing in the app lets the user see or change them. The user asked what can be configured; desired
retention (with a per-deck override), the maximum interval and fuzz are the settings that make sense to expose.

## What Changes

- Settings gets a **Scheduling** section, after Daily limits: Desired retention as a percent (70–97, default 90) with a
  plain explanation of the trade-off (higher means remembering more but reviewing more), Maximum interval in days
  (1–36500) and a "Fuzz due dates" checkbox (on by default) with a one-line explanation. A note says changes apply from
  each card's next review. Saved with Save settings; a value out of range blocks the save with an inline error naming
  the range, and nothing is saved. A spot is left beside the retention field for the workload estimate (next task).
- Test connections, which saves the settings before testing, refuses in the same way while any Settings field holds
  an invalid value (daily limits or scheduling), so it can never save what Save settings would refuse.
- The deck **Study options** form gets a "Desired retention" row: "Use default (90%)" (or "Inherit from “Bio” (80%)"
  when an ancestor deck has its own) or Custom (70–97%). Saving sends the override, or null for the inherited value.
  What a deck inherits comes from one resolver in the main process (nearest ancestor override, else the global
  setting), reached through a new `decks:inheritedRetention` channel.
- The number fields of Settings' Daily limits, the Study options rows and the new Scheduling fields share one number
  field component (visible or hidden label, inline range error tied to the field).
- Spec fixes carried over: the Study options keyboard wording (focus lands on the current choice of its first
  option), "Manage the current deck" lists Study options, and the Scheduling settings requirement states the fuzz
  threshold (intervals of 3 days or more).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `review-scheduling`: the fuzz threshold in Scheduling settings; what a deck inherits is resolved in one place.
- `setup-wizard`: the Scheduling section in Settings; Test connections refuses invalid settings.
- `deck-management`: the desired retention row in Study options; Study options listed in "Manage the current deck";
  the keyboard wording of Study options.

## Impact

- Renderer: new `components/SchedulingSettings.tsx` and `components/NumberField.tsx`; `components/LimitSettings.tsx`
  and `components/DeckPane.tsx` use the shared field; `screens/Setup.tsx` adds the section and one validation path for
  Save settings and Test connections.
- Main: `db/repo.ts` gets a deck-level retention resolver (the card-level one reuses it); `ipc.ts` and
  `shared/ipc.ts` add `decks:inheritedRetention`; a doc note on `domain/scheduler.ts` `step()`.
- No schema or migration changes: `config:save` already carries `fsrs`, and `decks:setRetention` exists.
- e2e: Settings Tab walk includes the scheduling fields; new screenshots `settings-scheduling` and
  `library-deck-retention`; the Study options check asserts the limits line is gone.

## Assumptions

- Desired retention is entered as a whole percent (70–97) and stored as a fraction (85 → 0.85). A stored value with a
  fractional percent is shown rounded and only changes if the user saves that field's section.
- The Scheduling section sits right after Daily limits (both are about studying), before the marker settings.
- Test connections with an invalid field shows "Connections not tested: …" with the same error Save settings gives,
  and neither saves nor tests anything.
- In Study options, the retention row's first choice is labelled "Use default (N%)" when no ancestor overrides
  retention, and "Inherit from “<ancestor>” (N%)" when one does. Choosing Custom starts the field at that value.
- Saving Study options sends both the limits and the retention override, whether or not each changed.
- The Study options form's header line changes from "Daily limits for …" to "Study options for …", since it now
  holds more than limits.
- Deck-management deltas are included even though the task lists review-scheduling and setup-wizard: the carried-over
  review items explicitly ask for them.
