# Design

## Context

Strict validation warns about any requirement whose text is longer than 500 characters. Six requirements in four specs are over that limit. T-001 already split deck-management for the same reason.

## Goals / Non-Goals

**Goals:** every spec passes `openspec validate --specs --strict`, and the specs mean exactly what they meant before.

**Non-Goals:** changing behaviour, rewording scenarios, or touching code.

## Decisions

- **Direct edits with `skip_specs: true`.** Each over-long requirement keeps its name and core statement. The behaviours split out of it become new requirements placed right after it in the main spec. I did not use deltas, because the CLI refuses a MODIFIED block that omits scenarios the current requirement has, so moved scenarios cannot be expressed. This matches the T-001 precedent.
- **Verdict logic list.** The seven-step list alone is over 500 characters. Steps 5–7 move to "Verdict when the rule is not met", and step 5 of "Verdict logic" points to it. The order and outcomes are unchanged.
- **Split by behaviour.** A sub-rule or a group of list items becomes its own requirement when it describes one behaviour: layout, apply gate, post-apply navigation, report contents, or a group of outcomes.
- **Scenarios move with their text.** Existing scenarios go to the requirement they illustrate, word for word. Some new requirements had no existing scenario. Each of these gets one scenario that restates current code behaviour:
  - "Answer changes are only offered": the repair system prompt in `src/main/prompts/repair.ts`.
  - "Marker misjudged leaves the checks alone": `parseProposal` drops `check_set` for non-editing fix types.
  - "Confirmed check edit saves a new version": `AppealService.confirm`.
  - "Answer key corrected": `AppealService.confirm` calls `CardService.editText`, which requeues generation.

## Risks / Trade-offs

- The change folder has no deltas, so the archive does not sync any specs. The edits are already in `openspec/specs/`.
