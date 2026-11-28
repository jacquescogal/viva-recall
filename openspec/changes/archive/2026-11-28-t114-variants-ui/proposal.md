## Why

R-041: free-text cards can carry up to two reworded questions, and study already asks them, but nothing in the app
lets the learner ask for them or look after them. This step adds the controls. Write cards gets a sticky "Also make
2 reworded questions" checkbox. The card page gets a Question variants section where the learner can see, make,
recheck, regenerate and delete them and switch them off. Study shows a small "Reworded" badge when it asks one.
The learner pays for every model call, so each button that makes one says so and is unavailable while a call for
that card is running.

The T-113 review also left three appeal follow-ups. The Appeal screen should show the question the learner was
actually shown. The appeal prompt should say whether that question was a rewording or an earlier wording, and that a
confusing rewording is not a reason to rewrite the card's question. The appeal regression gate should mark the
disputed answer against the question shown.

## What Changes

- **Write cards**: a sticky "Also make 2 reworded questions" checkbox beside Tags, next to "Mark these myself", for
  free text only. It stays set across cards and card type switches. A free-text card saved with it ticked is created
  with `{ variants: true }`, which costs one more model call per card (said next to the box).
- **Card page, Question variants section** (free-text cards):
  - lists up to two reworded questions;
  - "Generate one more" (one model call) is unavailable at two, with "This card already has two reworded questions.
    Delete one to make another.";
  - Delete on each;
  - a "Use reworded questions" toggle;
  - stale ones are labelled "Stale: the question or answer changed" and offer Recheck and Regenerate (one model call
    each);
  - while a call for the card's reworded questions runs (or the card's writing-time job will make them), Generate,
    Recheck and Regenerate are unavailable with a readable reason;
  - a failed writing-time attempt and failed actions are shown in the section;
  - everything is keyboard-operable, focus is placed after each action, outcomes are announced politely, and nothing
    navigates away when a call finishes.
- **Study**: a "Reworded" badge above the question when the queue item carries a reworded question.
- **Appeals**:
  - `appeals:context` returns the question shown and whether it was a rewording or an earlier wording;
  - the Appeal screen shows the question shown and, when it differs, the card's question;
  - the appeal prompt names the kind and says a confusing rewording is no reason to rewrite the card's question
    (`APPEAL_PROMPT_VERSION` bumped);
  - the regression gate (and the save-time regression on confirm) marks the disputed answer against the question
    shown.
- **e2e**: the keyboard walkthrough writes a card with the box ticked (the stub answers), opens its card page, sees
  two reworded questions, edits the answer, sees them stale and regenerates one. New screenshots `card-variants` and
  `card-variants-stale` are checked in light and dark.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `question-variants`: the card page section, the Study badge, and appeals naming the kind of the question shown and
  marking the disputed answer against it.
- `card-authoring`: the sticky Write cards checkbox.
- `keyboard-navigation`: keyboard and focus rules for the Question variants section and the walkthrough steps.

## Impact

- `src/renderer/src/components/VariantsList.tsx` (new) and its test, `src/renderer/src/screens/CardDetail.tsx`,
  `Author.tsx`, `Study.tsx`, `Appeal.tsx`.
- `src/main/services/appeals.ts`, `src/main/services/marking.ts` (a bank entry may name its own question),
  `src/main/services/cards.ts` (extra bank entries may too), `src/main/prompts/appeal.ts`, `src/main/ipc.ts`,
  `src/shared/types.ts`.
- `e2e/run.mjs`.
- Cost: no new model calls beyond what the user asks for. Each Generate, Recheck and Regenerate is one generator call
  (plus at most one repair retry for Generate and Regenerate, as before). The box costs one extra call per card.

## Assumptions

- "Generate one more" asks for one reworded question per press, as R-041 words it, even when the card has none. Two
  presses cost two calls. Writing the card with the box ticked makes both in one call.
- Regenerate on a stale reworded question deletes it (no model call), then asks for one new one. If that call fails,
  the stale one stays deleted and the error is shown; Generate can be pressed again. Deleting first makes sure the
  new one replaces the stale one the learner picked, not the oldest stale one.
- Generate is unavailable once the card has two *fresh* reworded questions. With stale ones it stays available and
  replaces the oldest stale one, as the service already does.
- Deleting a reworded question needs no confirmation. It is cheap to undo (one call) and only one is affected.
- The "Use reworded questions" toggle is always shown. While the card has no fresh reworded question it says it has
  no effect yet.
- The question shown counts as a rewording when it matches the text of one of the card's current reworded questions.
  Otherwise it is described neutrally as "a rewording or an earlier wording", because a reworded question deleted
  since looks the same as an earlier wording. Marks do not record which reworded question was shown, and adding that
  would need a migration this task does not take.
- Editing a self-marked card no longer queues check generation (found in verification; it predates this branch). It
  is fixed here because the learner is cost-sensitive and the e2e walkthrough edits a self-marked card.
- When an appeal proposes a new question (ambiguous question), the gate marks the disputed answer against the new
  question, as before. Otherwise it uses the question shown.
- No new keyboard shortcuts are added, so ShortcutsHelp is unchanged.
