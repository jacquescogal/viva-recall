# Design

## Context

- `marks.marker_profile_id` is `NOT NULL REFERENCES marker_profiles(id)`, and foreign keys are enforced (`db/connection.ts`). Every mark therefore needs a real `marker_profiles` row, Jev ones included.
- `Context.activeProfile()` and the `marker:status` IPC both call `repo.findMarkerProfile(kind, modelVersion)`. A missing row means "not calibrated". That blocks `MarkingService.markStudy` and drives the "Calibration · needed" nav badge, the Study banner and the "Uncalibrated" label in Run checks.
- `CalibrationService.run()` sends Jev to `reportAt(samples, DEFAULT_THRESHOLDS, 'check')` and Laya to `searchThresholds()`.
- `JevMarker.modelVersion()` returns the configured model string without a network call, so working out the Jev profile key is free.
- Existing installs may already have Jev rows with `report.mode === 'check'`, and marks point at them.

## Goals / Non-Goals

**Goals:**
- Jev is "calibrated" by construction for any model version, with no network calls and no user step.
- No schema migration. Existing marks and profiles keep working.

**Non-Goals:**
- Per-model threshold tables for Jev. Every Jev model uses `DEFAULT_THRESHOLDS` until TypeSafe publishes different recommendations.
- An optional, non-gating fixture diagnostic for Jev. It's dropped, not hidden.
- Any change to Laya calibration behavior.

## Decisions

**1. Static Jev profiles are real rows, created on first need (find or create).**
`CalibrationService.profileFor(kind, modelVersion)` (which `activeProfile()` delegates to, so it can be unit-tested against a repo) returns the latest existing Jev row for the `(jev, modelVersion)` key if there is one, whatever its `mode`. Otherwise it inserts one with `t_yes/t_no` from `DEFAULT_THRESHOLDS` and returns it. Laya keeps its current find-only path.
- *Alternatives considered:* a virtual profile with no row, which breaks the foreign key on `marks`; making `marks.marker_profile_id` nullable and storing marker and model on each mark, which needs a migration and touches every mark reader for no gain while Laya still needs profiles.
- *Why reuse old `check` rows:* their thresholds are already 0.7 / 0.3, and reusing them keeps one model's marks under a single profile.

**2. A small, non-null report for static profiles.**
`report_json` is `NOT NULL` and the UI reads `report.mode` and `report.balanced_agreement`. Static rows store a minimal `CalibrationReport` with `mode: 'static'`, the thresholds, zero counts, empty `disagreements`/`borderline`/`by_verdict`, and `low_agreement: false`. `CalibrationReport.mode` becomes `'static' | 'check' | 'search'`. `'check'` is kept only so old rows still parse and render.
- *Alternative:* make `report` nullable on `MarkerProfile`. Rejected because every reader would need null handling, and a typed stub is simpler.
- The saved-profiles table shows "fixed" in the agreement column for `'static'` rows, because there's no measured agreement to show.

**3. One path for the profile lookup.**
`marker:status` calls `ctx.activeProfile()` instead of `repo.findMarkerProfile` directly. The status the renderer sees and what marking uses then can't drift apart, and the nav badge, Study banner and Run checks label all clear for Jev without special cases in the renderer. Creating the row during a status read is acceptable: it's idempotent, and it happens the moment Jev is configured anyway.

**4. The renderer keys off the marker kind, not the profile, for visibility.**
`App.tsx` leaves `calibration` out of the nav items when `status.kind === 'jev'`, and the wizard's `onDone` sends Jev to `library` and Laya to `calibration`. `Setup.tsx` shows "Finish" for Jev and "Finish and calibrate" for Laya, and shows the "requires a new calibration" notice only when the edited config's marker is Laya. `Calibration.tsx` removes every `isJev` branch. If someone lands on it with Jev active (a stale route), it shows a one-line note that Jev uses fixed 0.7 / 0.3 thresholds and needs no calibration.

**5. The calibration service is Laya-only.**
`CalibrationService.run()` rejects a Jev marker with a clear error, so no fixture calls are made even if the IPC is invoked. `reportAt` keeps its current shape, since `searchThresholds` uses it. Its `mode` parameter goes, because it's always `'search'` now.

## Risks / Trade-offs

- [A TypeSafe model release changes the recommended thresholds] → `DEFAULT_THRESHOLDS` is still a single point of change. A per-model table can be added later without changing the spec's structure.
- [Losing the Jev borderline-fixture signal for weak check wording] → The per-card regression bank and Run checks cover check quality on the user's real cards, and the opt-in live test (`jev.live.test.ts`) still runs the fixtures through Jev at 0.7 / 0.3 in development, via `CalibrationService.collectSamples()`, which `run()` wraps for Laya.
- [A status read writes to the DB] → The write is idempotent, keyed by `(marker, model_version)`. A race between two concurrent first reads could insert two identical rows. That's harmless because lookup takes the latest. If it matters, the insert can be guarded by a transaction (better-sqlite3 calls are synchronous, so in practice it doesn't happen).

## Migration Plan

No schema migration. On first launch after upgrading, an existing Jev install reuses its saved `check` profile. A Jev install that never ran the health check gets a static row on its first status or marking call, and study unblocks immediately. Rollback: older builds read `mode: 'static'` rows as plain profiles with 0.7 / 0.3, so they keep marking.
