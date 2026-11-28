## Context

T-112 built the reworded-question service and IPC (`variants:list`, `inProgress`, `generate`, `recheck`, `delete`,
`setUse`, card change events from each). T-113 made study and exams ask them (`StudyItem.variant`) and recorded the
question shown on marks (`MarkRow.question_shown`). This change is mostly renderer work, plus the appeal follow-ups.

## Decisions

### A `VariantsList` component on the card page
`src/renderer/src/components/VariantsList.tsx` takes the card and `cardsVersion`. It loads `variants:list` and
`variants:inProgress` keyed on both. The app bumps `cardsVersion` on every card change event, and the service fires
one when a call starts and when it ends, so the section follows calls made anywhere (including the writing-time job)
without polling. CardDetail renders it for free-text cards between the tags and the notices, outside the tab list,
so it can be seen at a glance.

- `busy` = `inProgress` from main, or a local action running. While busy, Generate, Recheck and Regenerate get
  `aria-disabled="true"`, an `aria-describedby` to the reason line, and a click handler that does nothing. They stay
  focusable, so focus is not dropped onto the page when a call starts and a keyboard user can hear the reason.
  Generate at two fresh works the same way, pointing to the limit message.
- Delete and the toggle are free (no model call). They wait only while another action from this section runs
  (Delete is aria-disabled then; a toggle change is ignored).
- Regenerate = `variants:delete` then `variants:generate(card, 1)`. The service fills free slots and only deletes the
  oldest stale ones, so deleting first is how the one the user picked gets replaced. If the generate call fails, the
  error says the stale one was deleted and to press Generate one more, and focus goes to Generate.
- `act()` holds a ref-based in-flight flag set synchronously on press, so two presses before React re-renders make
  one request.
- Focus: each action notes which element to focus once the list reloads: Generate, a variant's Delete (by id), or
  nothing. It applies it only if focus is still inside the section or on nothing in particular (`nothingFocused`).
  The variant rows give their buttons `data-variant-id`, so the right one can be found after a reload.
- Announcements go through the card page's existing polite status line (the one Suspend and Tags use), passed in
  as `announce`, so the page keeps a single live region. The line's text is keyed on a counter (like Write cards'
  saved line), so the same outcome twice is read again.

### Write cards
One `variants` state next to `selfMark`. The options object is built from whichever flags are on, so with none on the
call stays the plain 4-argument one. The box goes in `.write-sticky-options` after "Mark these myself", in Free text
mode only. A small muted note beside it says "one more model call per card". The Author edit stays inside the submit
function and that row, to stay clear of the From notes work in parallel.

### Study badge
The question area already has a Retry badge row. It now shows when the item is a retry or has a `variant`, and adds
`<span class="badge info">Reworded</span>` for the latter. Nothing else in Study changes.

### Appeals
- `AppealService.context` also returns `shown: { text, kind: 'reworded' | 'unknown' } | null`. It is null when no
  question was recorded, or when the recorded one equals the card's question (for exams too). `kind` is `reworded`
  when the text equals one of the card's current reworded questions, otherwise `unknown`.
- `appeals:context` passes `shown` to the renderer. `Appeal.tsx` shows "Question you were shown" (with "a reworded
  question" or "a rewording or an earlier wording of your card's question") and "Your card's question" when `shown` is set, and only the card's question
  otherwise.
- `appealContext` takes `questionShownKind` (`reworded` or `unknown`). Both say that a confusing rewording is not a
  reason to rewrite the card's question (no `ambiguous_question` for that). `unknown` says "a rewording or an earlier
  wording" and claims no edit. `APPEAL_PROMPT_VERSION` → `appeal-2026-11-28.3`.
- Regression: bank entries passed to `MarkingService.regression` may carry an optional `question`, used instead of
  the run's question for that entry (and for its "previous" verdict). The gate's disputed entry and `saveChecks`'s
  `extraBank` entry carry the question shown, unless the proposal has a `new_question`.

### e2e
In the keyboard walkthrough's Write cards flow, after the self-marked card:

1. Type a question and answer, Tab to "Also make 2 reworded questions", press Space, Tab to Submit, press Enter.
2. Wait for the card to be ready with two variants (setup read via IPC).
3. Esc to the session review, Tab to the card's link, Enter opens its card page. Tab to the section and check two
   variants and that Generate is unavailable with the limit message (shot `card-variants`).
4. Arrow keys to the Edit card tab, Tab to the Answer, type, Tab to Save, Enter. The section now shows both stale
   (shot `card-variants-stale`).
5. Tab to the first Regenerate, Enter. Focus lands on the new variant's Delete, one is fresh and one is stale.
6. Delete the card again (setup) so later flows see the same queue.

Both shots go into `EXPECTED_SHOTS` after `write-radio-focus`. The walkthrough runs once per theme, so each shot is
taken in light and dark.

### Editing a self-marked card (fix found in verification)
`CardService.editText` used to queue check generation for every edit, so editing a self-marked card made a model call
the learner never asked for. It now skips the job while manual marking stays on, and unsets the active check set
when the text changed (those checks were written for the old text; turning manual marking off then queues new ones,
as for an image-only answer). The image-answer rule from T-121 is unchanged: when that card's answer regains text,
manual marking is turned off and one job is queued. Edit card says "Save" and that no model call is made for a
self-marked card. `IMAGE_ANSWER_REASON` moved to `@shared/types` so the renderer can tell the two cases apart.

### Coverage note
The writing-time path in the card's generation job, where one extra call returns both reworded questions, is covered
by T-112's service tests (`variants.test.ts`, `generation.test.ts`). The e2e walkthrough uses the self-marked path,
because the e2e stub fails check generation.

## Risks / Trade-offs

- If Regenerate's generate call fails after the delete, the stale one is gone. It was never asked anyway, and the
  error is shown with Generate available.
- `kind` is a text match. A question shown that matches no current reworded question is described neutrally ("a
  rewording or an earlier wording"), because a deleted reworded question and an earlier wording look the same.
