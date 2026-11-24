# Proposal

## Why

Multiple-choice cards can be written and edited (T-006, T-007) but are held out of study, so they never get reviewed. Study needs to present them, mark the choice without the marker, and schedule them like any other card.

## What Changes

- Lift the hold: due multiple-choice cards join the study queue and study-ahead. The Study lobby's due count, the deck due counts, the forecast and maturity already count every ready card, so they now agree with what a session presents.
- Study shows a multiple-choice card's options in a fresh random order every time it is presented. The user picks an option by clicking it or pressing its number (1–8), then submits with Enter or Submit.
- Submitting is marked deterministically in the main process by option identity, not display position: correct → `correct` verdict and Good (with the existing one-tap "That was easy" upgrade), wrong → `wrong` verdict and Again. No marker request is made and calibration is not needed.
- Each submit records a mark (no check set and no marker profile) and an `auto` review-log entry with the answer time.
- The result highlights the correct option (and the wrong pick, if any) and offers no Dispute. The appeals service refuses to open an appeal on a multiple-choice mark; card detail hides Dispute for those marks.
- Keyboard: number keys choose an option before submitting and keep their rating meaning after; keyboard-navigation is updated to say so.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `multiple-choice-cards`: remove "held out of study"; add studying, deterministic marking, recording, shuffling and no-dispute requirements.
- `keyboard-navigation`: Enter-submit and number-key requirements cover multiple-choice cards (number keys pick an option before submit).
- `grade-appeals`: "Dispute any mark" excludes multiple-choice marks.
- `answer-marking`: "Mark history" limits check-set version, marker profile and check results to marker-produced marks; multiple-choice marks store none.
- `marker-calibration`: "Marker profiles" requires a profile ID only on marker-produced marks.

## Impact

- `src/main/domain/mcq.ts` (new, pure marking rule reused later by exam mode), `src/main/services/study.ts`, `src/main/services/appeals.ts`, `src/main/db/repo.ts` (`dueCards` filter, nullable mark references), `src/main/db/migrations.ts` (migration 10 rebuilds `marks` with nullable `check_set_id` / `marker_profile_id`), `src/shared/types.ts` (`StudyItem.choices`, `MarkRow` nullable refs).
- Renderer: `screens/Study.tsx`, `keys.ts`, option styles in `styles.css`, and a small guard in `screens/CardDetail.tsx` (no Dispute / check version for multiple-choice marks).

## Assumptions

- **Mark storage:** multiple-choice marks live in the existing `marks` table so mark history, review-log links and timing keep working. The table's `check_set_id` and `marker_profile_id` become nullable (migration 10, a SQLite table rebuild derived from the current table definition; ids 7–9 are reserved for other tasks); multiple-choice marks store NULL for both, `{}` as check results, the chosen option's text as the learner answer, subtype NULL, and a reason naming the chosen and correct options. Free-text marks are unchanged.
- **Option identity:** the renderer submits the chosen option's text; the main process looks it up among the card's current options (ignoring case and surrounding spaces, which option rules already make unique). If the option no longer exists because the card was edited mid-session, submit fails with a readable message and nothing is recorded.
- **Shuffling** happens in the main process each time the queue is built (`study:due`), so each session presents a fresh order; the order is fixed for the card within that session.
- **Manual marking** is ignored for multiple-choice cards in study (they are always marked deterministically). The existing spec keeps the toggle harmless for multiple-choice cards, so `setManual` is not changed to reject them.
- **Number keys after the result:** a multiple-choice result applies its rating automatically and shows no rating buttons, so number keys do nothing there (same as a correct free-text verdict). They keep their rating meaning wherever rating buttons are shown.
