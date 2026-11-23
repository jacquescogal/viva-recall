# Proposal

## Why

The Study screen shows a due count and nothing else, and a finished session reports only "N cards reviewed". The app can't answer two questions people ask before and after studying: how long will today take, and am I improving? It also offers no way to get ahead of a busy day. The review log, marks and FSRS state already hold most of the answer. The one gap is how long answers take, and every day without recording that is lost data.

## What Changes

- Record how long each answer took, from question shown to verdict (or self-rating screen), on every new review-log entry. Carry it over when an entry is replaced.
- Show a time estimate for the due cards in the lobby: the median of recent answer times, or a labelled fixed estimate until enough answers are timed.
- Show progress in the lobby for the selected decks: retention on review cards over the last 30 days, with the auto-marked share and a daily trend, plus the count of mature cards and its trend.
- Add a forecast calendar to the lobby, marking how many cards fall due on each local date. Selecting a day shows that day's count, estimate and deck breakdown.
- Add **study ahead**: from a selected future day, start a session with every ready card due on or before that day. Reviews count as real FSRS reviews.
- Replace the "Session complete" line with a session summary: verdict counts, why wrong answers were wrong, disputes and overturns, the questions missed, time taken, and what's due next.
- No streaks or other gamification.

## Capabilities

### New Capabilities

- `study-stats`: workload and progress statistics on the Study screen: time estimate, retention and mature-card trends, the forecast calendar, and the end-of-session summary.

### Modified Capabilities

- `review-scheduling`: **Due queue** gains an explicit study-ahead queue, up to a chosen date. **Append-only review log** gains the answer duration, which is kept when an entry is replaced.

## Impact

- **DB**: new migration adding nullable `answer_ms` columns to `review_log` and `marks`. No table rebuild. Existing rows stay `NULL`, meaning "not timed". The mark holds the duration so that ratings applied later (self-rating an unsure mark, or an appeal) can copy it.
- **Main process**: `Scheduler.apply` / `override` and `StudyService` take and carry the duration. New read-only stats queries in `Repo` for retention, maturity, forecast and timing. `StudyService.due` takes an optional ahead-to date.
- **IPC**: `study:submit`, `study:manualRate` and `study:selfRate` take an answer duration. `study:due` takes an optional ahead-to date. New `study:stats` and `study:forecast` channels. Appeal-applied ratings carry the mark's duration.
- **Renderer**: Study lobby (estimate, progress, calendar, study ahead) and a new session-summary view. All statistics drawn with CSS / inline SVG, with no new dependencies.
- **Keyboard**: the calendar must work from the keyboard alongside the existing study shortcuts (`keyboard-navigation` behaviour is unchanged).
