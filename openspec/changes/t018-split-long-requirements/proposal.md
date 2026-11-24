# Proposal

## Why

`openspec validate --specs --strict` fails because six requirements in answer-marking, card-repair, grade-appeals and marker-calibration have more than 500 characters of requirement text. T-001 fixed the same problem in deck-management. Here we fix the remaining four specs so that every spec passes strict validation.

## What Changes

The requirement text in these specs is reorganised. Behaviour does not change, and no code changes.

- **answer-marking**: "Verdict logic" keeps steps 1–4. Steps 5–7 move to "Verdict when the rule is not met", in the same order. Resolving unsure checks becomes its own requirement, "Unsure checks in the verdict".
- **card-repair**:
  - "Fix with assistant" keeps the entry point. The docked pane and drawer layout moves to "Repair pane layout".
  - "Plain-language diagnosis with one-click options" keeps the option list. The rule that the assistant never changes the user's answer itself moves to "Answer changes are only offered".
  - "Applying an option" keeps the per-action effects. The bank gate moves to "Applying an edit_checks option", and the Library flash and blocked-apply behaviour move to "After applying an option".
- **grade-appeals**: "Seven appeal outcomes" lists the seven `fix_type`s. What each one does moves to three new requirements: "Outcomes that leave the checks unchanged", "Outcomes that edit the checks" and "Outcomes that change the card".
- **marker-calibration**: "Threshold calibration" keeps the threshold search. What the report contains moves to "Calibration report".

Existing scenarios move with the text they illustrate, and their wording is unchanged. Some new requirements had no scenario. Each of these gets one new scenario, which restates current behaviour (checked against `src/main/services/appeals.ts`, `src/main/services/repair.ts` and `src/main/prompts/repair.ts`).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none: no spec-level behaviour changes. The four main specs are reorganised in place, so `.openspec.yaml` sets `skip_specs: true`.)

## Impact

- Only files under `openspec/` change. No code, API or data changes.
- `openspec validate --specs --strict` passes for all specs.

## Assumptions

- The split edits `openspec/specs/` directly, the same way T-001 did (commit af0384b), and the change sets `skip_specs: true`. I tried expressing it as MODIFIED/ADDED deltas first, but the OpenSpec CLI rejects a MODIFIED block that drops scenarios from the current requirement, even when those scenarios move to an ADDED requirement. A meaning-preserving split therefore cannot be written as deltas that archive.
- Some existing scenarios do not match the current UI text word for word. For example, the Library flash reads "new checks are being generated, and the card will be retested". These scenarios are kept as they are, because rewording them is outside a meaning-preserving split.
