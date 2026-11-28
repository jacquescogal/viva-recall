# Proposal

## Why

The exam planner exists in the main process (exam dates, plans, applying a suggestion) but there is no way to use it from the app. Learners need to set a deck's exam date, read the advice and adopt the suggested new-card limit from the Library's deck pane, and see the countdown where they start studying.

## What Changes

- An "Exam planner" action in the Library deck pane header opens an inline panel (one deck form at a time, like Study options) with the deck's exam date field (keyboard date entry, Set date, Clear), the plan figures, an on-track or behind message, and a "Use N new cards a day" button.
- The plan figures say plainly that they are optimistic: every review is assumed answered right.
- The plan is requested only when the panel opens and after the date or the limit changes through it; a busy state shows while it is worked out and a reply to an older request is ignored.
- Focus is kept sensible after Set date, Clear and applying, and the outcome is announced politely. No async completion navigates.
- The Study lobby shows "Exam in N days" (or today / passed) for the selected decks that have an exam date.
- The e2e keyboard walkthrough sets an exam date and applies the suggestion by keyboard; a new `library-deck-exam-planner` screenshot is taken in Light and Dark.

## Capabilities

### New Capabilities

### Modified Capabilities
- `exam-planner`: adds the planner panel in the deck pane and the Study lobby countdown.
- `keyboard-navigation`: the planner panel's keyboard use, focus and announcements, and its walkthrough steps.

## Impact

- New `src/renderer/src/components/ExamPlanner.tsx` and `ExamPlanner.test.tsx`.
- `src/renderer/src/components/DeckPane.tsx`: the "Exam planner" header button and the `planner` deck form.
- `src/renderer/src/screens/Study.tsx`: the lobby countdown line.
- `e2e/run.mjs`: planner steps in the keyboard walkthrough, a new expected screenshot.
- No IPC, schema or scheduling change: the channels from the exam-planner change are used as they are.

## Assumptions

- The panel is an inline deck form opened from an "Exam planner" header button (like Study options), not always shown, so the plan (about 300 ms on a very large deck) is worked out only when asked for.
- The buffer stays at its default of 2 days; the panel does not offer a buffer field.
- A save or apply still in flight when the panel closes asks for no plan afterwards.
- A date is sent when Set date is pressed (Enter in the field submits), never per keystroke. Set date is disabled while the field is empty or holds the saved date.
- "Use N new cards a day" is offered only when the deck is behind (its current new-card limit does not meet the plan) and the plan has a suggestion. On track, only the on-track message shows: the planner is advice and never offers a lower pace.
- "On track" means the deck's current new-card limit meets the plan; "behind" means it does not.
- After applying, the button goes away (the limit now equals the suggestion), so focus moves to the plan's status message; after Clear, focus goes to the date field; after Set date, focus stays where it was.
- The Study lobby countdown lists only decks explicitly selected in the deck picker (not "All decks"), counted in local calendar days from the renderer's today; one deck reads "Exam in N days", several read "<short path>: exam in N days" joined by " · ", so same-named subdecks stay apart.
- The e2e walkthrough plans the "Exam practice" deck after the exam flow (exam mode leaves its three cards unstarted, and nothing later in the walkthrough uses its new-card limit). It first sets the deck's limit to 0 in Study options by keyboard, so the plan is behind and the suggestion can be applied. The date is typed in the field order of the renderer's locale.
