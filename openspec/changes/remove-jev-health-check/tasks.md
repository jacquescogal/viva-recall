# Tasks

## 1. Static Jev profiles (main process)

- [x] 1.1 Add `'static'` to `CalibrationReport.mode` in `src/shared/types.ts` (keep `'check'` for old rows) and a `staticReport(t)` helper that builds the minimal report from design decision 2; verify `npm run typecheck` passes
- [x] 1.2 Make `Context.activeProfile()` find or create for Jev: reuse the latest `(jev, modelVersion)` row of any mode, otherwise save a static profile at `DEFAULT_THRESHOLDS`; Laya stays find-only. Add unit tests: first call creates exactly one row with 0.7 / 0.3; a second call creates none; an existing `check` row is reused; changing the Jev model creates a new row and keeps the old one; Laya with no profile still returns undefined
- [x] 1.3 Route `marker:status` in `src/main/ipc.ts` through `ctx.activeProfile()`; verify with a test that a fresh Jev config reports a non-null profile and that `markStudy` succeeds without any calibration run (recorded mark has that profile's ID)

## 2. Laya-only calibration service

- [x] 2.1 Remove the Jev branch from `CalibrationService.run()` (throw a clear error for a Jev marker, before any `noul` call) and drop `reportAt`'s `mode` parameter; update `calibration.test.ts`: replace the Jev `mode === 'check'` test with one asserting `run()` rejects Jev and makes zero marker calls, and keep the Laya search tests green (`npm test`)

## 3. Renderer

- [x] 3.1 `App.tsx`: omit the Calibration nav item when the marker is Jev, and send the wizard's `onDone` to `library` for Jev and `calibration` for Laya; verify by running the app with Jev configured (no Calibration item, no "needed" badge, Study has no calibrate banner)
- [x] 3.2 `Setup.tsx`: final button reads "Finish" for Jev and "Finish and calibrate" for Laya; show the "requires a new calibration" notice only when the edited marker is Laya; verify in the wizard and settings for both markers
- [x] 3.3 `Calibration.tsx`: remove all `isJev` branches (title, copy, button labels, "Save result"); show a one-line note if opened with Jev active; show "fixed" in the agreement column for `static` profiles in the saved-profiles table; verify `npm run typecheck` and that the screen renders for Laya and for a stale Jev route
- [x] 3.4 Check `CardDetail.tsx` Run checks no longer shows the "Uncalibrated" label with Jev configured (it reads `calibrated` from the marking service, so this should follow from 1.2); verify in the running app

## 4. Docs

- [x] 4.1 Rewrite the README's "Calibration: a health check, not curve fitting" section: Jev uses fixed 0.7 / 0.3 per model with no run, Laya keeps the threshold search and its results table; update the `npm run dev` comment that mentions the health check; verify no "health check" wording remains (`grep -ni "health check" README.md`)
- [x] 4.2 Update the Purpose line of `openspec/specs/marker-calibration/spec.md` so it no longer mentions a Jev health check; verify `openspec validate --specs` passes (strict reports the same five long-requirement warnings as before this change)

## 5. Integration check

- [ ] 5.1 Run `npm test` and `npm run typecheck`, then do an end-to-end pass in the app: fresh setup with Jev goes straight to the library and a study answer is auto-marked; switching to Laya in settings shows the recalibration notice and the Calibration nav item with "needed"
  - Verified in the built app (Playwright + Electron, seeded DB): with Jev, the nav has no Calibration item, Study has no calibrate banner, the status read created one static `jev/jev-1.14.0` row at 0.7 / 0.3, and changing the Jev model shows no notice; switching to Laya shows the notice and, once saved, Calibration with "needed" and the Laya-only screen.
  - Not yet verified: the wizard's Finish routing (connection tests need real LLM keys), and a live Jev auto-mark in the app. In this sandbox the in-app request got a 403 even though curl through the proxy authenticates. Marking via a static profile is covered by a unit test.

## Workflow follow-up

- Archive the change with `/opsx:archive` once implemented and verified, syncing the delta specs into `marker-calibration` and `setup-wizard`.
