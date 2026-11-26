# Proposal

## Why

The study session summary's "Marker: N correct · N wrong · N unsure" line counts multiple-choice answers, which the marker never marks (they are checked locally against the correct option). The e2e study-summary screenshot shows "Marker: 3 correct" for a session where the marker marked only two answers, so the line misreports what the marker did.

## What Changes

- The summary's marker counts (correct, wrong, unsure and the wrong-by-reason split) cover only answers the marker marked; multiple-choice answers are left out.
- When no answer in the session was marked by the marker (for example an all-multiple-choice session), the Marker line is not shown.
- Multiple-choice answers still count toward reviewed, recalled and missed, and retries still count per card there.
- Marker counts stay per answer: a retried card marked twice contributes two verdicts, as before.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: the "Session summary" requirement now says its marker counts are for answers the marker marked; a new "Marker counts cover only marker-marked answers" requirement excludes multiple-choice answers, keeps counts per answer, and omits the line when there are none. All existing scenarios are kept.

## Impact

- `src/renderer/src/screens/Study.tsx`: a multiple-choice result no longer records a marker verdict in the session entry.
- `src/renderer/src/studyStats.ts`: `SessionEntry.auto` doc comment updated (summarize already skips entries with no marker verdict).
- Tests: `src/renderer/src/studyStats.test.ts`, `src/renderer/src/screens/Study.test.tsx`.
- e2e study-summary screenshot: "Marker: 2 correct · 1 wrong · 0 unsure" (two free-text answers plus the free-text retry), where it showed 3 correct with the MCQ answer; `e2e/run.mjs` does not assert the count, so it is unchanged.

## Assumptions

- The fix belongs where the session entry is recorded (Study screen): a multiple-choice result is recorded with no marker verdict, the same as a manual card. Its rating still comes from the review log, so recalled/missed are unaffected.
- The "unsure" count stays in the Marker line even when it is zero, as today; the acceptance example "Marker: 1 correct · 1 wrong" is read as the leading part of the line, not as a request to drop zero counts.
- No change to the `multiple-choice-cards` spec is needed: it already says multiple-choice answers are marked without any marker request.
