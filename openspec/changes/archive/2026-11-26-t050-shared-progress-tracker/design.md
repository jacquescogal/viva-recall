# Design

## Context

`SessionProgress` (T-038) renders a focusable `role=progressbar` wrapper holding an outlined track and, on hover/focus, a tooltip. Study's MCQ key handler treats a focused bar as in-card. Exam shows `Question {position + 1} of {exam.size}` as a muted span beside the countdown.

## Goals / Non-Goals

**Goals:** one presentational component used by both screens; text always visible; the "Question i of n" text is its own element so a later task (T-052, exam navigation) can turn it into a dropdown trigger.

**Non-Goals:** exam navigation, flags or a jump list; changing how Study counts finished cards or grows the total.

## Decisions

- **Keep the name `SessionProgress`** (an exam is also a session) rather than renaming; fewer moving parts for parallel tasks. Props: `done`, `current`, `total`, and an optional `label` for the progressbar's accessible name ("Session progress" / "Exam progress").
- **Structure:** an outer `.session-progress` flex row holds two siblings: the track (`.session-progress-track`, which carries `role="progressbar"` and the aria values, with the fill inside) and the text (`.session-progress-text`, a plain `<span>`). The role sits on the track, not the row, because a progressbar's children are presentational; keeping the text outside it lets T-052 swap the span for a `<button>` without hiding it from assistive technology. Alternative considered: role on the wrapper (as before) — rejected for that reason.
- **Text helper:** `progressText(current, total)` returns "Question i of n" and is used for both the visible text and `aria-valuetext`.
- **No focus:** drop `tabIndex`, the hover/focus state, the tooltip and the `useKey` Escape handler. Study's MCQ handler drops the `.closest('.session-progress')` special case since the bar can no longer hold focus.
- **Exam:** the countdown stays in the header row beside the heading; the tracker sits under it, as in Study. `done` = answered count from local `answered` state, `current` = position + 1, `total` = exam.size.
- **Styles:** only the progress block of `styles.css` changes: the row becomes `display:flex; align-items:center; gap`, the track flexes to fill, the text is `--muted`, small, `white-space: nowrap`, tabular numerals so the bar doesn't jitter as digits change; the focus-visible and tip rules go.

## Risks / Trade-offs

- [Screen readers may announce the words twice — the value text and the visible span] → acceptable: it is short, and the span is the visible label T-052 will make interactive.
- [Exam tests query "Question N of M" text] → the visible span keeps that exact text.
