# Proposal

## Why

Review of `t047-summary-marker-count` found that its scenario quotes "Marker: 1 correct · 1 wrong", but the summary always printed every count, so the real text was "Marker: 1 correct · 1 wrong · 0 unsure". Zero counts are surplus text in a one-line summary.

## What Changes

- The session summary's Marker line shows only the correct, wrong and unsure counts that are not zero, joined by " · ". The "wrong because: …" suffix is unchanged.
- The Marker line is still hidden when the marker marked no answers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `study-stats`: "Marker counts cover only marker-marked answers" now says a zero count is left out of the marker counts, and adds a "Zero counts are left out" scenario; its existing scenarios are kept. "Session summary" is unchanged: its list of counts is narrowed by this requirement, and restating it there would push that requirement over the strict length limit.

## Impact

- `src/renderer/src/screens/StudySummary.tsx`: Marker line rendering.
- `src/renderer/src/screens/Study.test.tsx`: updated expectation, and a test of the exact acceptance example.

## Assumptions

- This reverses the `t047-summary-marker-count` assumption that "0 unsure" stays in the Marker line even when it is zero. Per the orchestrator's decision, every zero count (correct, wrong or unsure) is now hidden.
