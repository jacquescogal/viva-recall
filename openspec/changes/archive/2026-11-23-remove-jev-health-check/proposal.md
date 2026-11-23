# Proposal

## Why

Jev's probabilities are already calibrated, so Viva Recall always marks with TypeSafe's recommended thresholds (yes ≥ 0.7, no ≤ 0.3). The Jev "health check" never changes those thresholds. It still sends 60 fixture answers to the API, and until the user saves the result, Jev can't auto-mark study answers. That makes it a gate that costs API calls and setup time without changing anything. Jev's thresholds should come with the model version.

## What Changes

- Jev auto-marks as soon as it is configured. Its marker profile for each model version uses fixed 0.7 / 0.3 thresholds and is created automatically the first time it is needed, with no fixture run.
- If a Jev profile already exists for the model version (saved by an earlier health check), it is reused, so marks for one model don't end up split across two profiles.
- **BREAKING (behavior):** the Jev health check is removed: no fixture run, no agreement report and no borderline-fixture list for Jev. Calibration (the threshold search) is Laya-only.
- The Calibration screen and its nav item appear only when Laya is the active marker. For Jev, the "Calibration · needed" badge never shows.
- When Jev is selected, the setup wizard's final button says "Finish" and opens the library instead of the calibration screen.
- Changing the Jev model version, or switching to Jev, no longer asks for recalibration. Switching to Laya or changing the Laya checkpoint still does.
- Old Jev profiles saved by the health check stay in the database, because existing marks refer to them.
- The README's calibration section is rewritten to match.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `marker-calibration`: the Jev health check is removed. Threshold calibration applies only to Laya. Marker profiles cover static Jev profiles, created automatically per model version. The calibration gate before study applies only to Laya.
- `setup-wizard`: finishing setup with Jev skips calibration. Changing marker settings only asks for recalibration when the result is a Laya marker that has no profile yet.

## Impact

- **Main process:** `services/calibration.ts` (drop the Jev `check` branch), `context.ts` (`activeProfile()` finds or creates the static Jev profile), `ipc.ts` (`marker:status` goes through `activeProfile()`), `db/repo.ts` (helper to create a static profile).
- **Shared types:** `CalibrationReport.mode` gains `'static'` for new Jev profiles. `'check'` stays readable for old rows.
- **Renderer:** `screens/Calibration.tsx` (Laya-only copy, Jev branches removed), `App.tsx` (nav item hidden for Jev, wizard routes to the library), `screens/Setup.tsx` (button label, marker-change notice).
- **Database:** no migration. The `marker_profiles` and `marks` schemas are unchanged.
- **Tests:** calibration and marking unit tests covering Jev.
- **Docs:** the README's calibration section and the setup line in its dev instructions.
- **API usage:** setting up Jev no longer makes 60 marker calls.
