# Design

## Context

The backend (T-006) validates multiple-choice input with the shared `validateMcq` (`src/shared/mcq.ts`) and exposes `cards:createMcq` / `cards:editMcq`, both taking options as `{ text, correct }` items and rejecting blank options. The renderer has no component test harness; only pure modules under `src/renderer/src/*.ts` are unit tested. T-011 will also edit `CardDetail.tsx`, so edits there should stay local.

## Goals / Non-Goals

**Goals:** one option-list editor used by both Write cards and Card detail; live validation identical to the backend's; keyboard-first writing.

**Non-Goals:** study of multiple-choice cards and due counts (T-008); option reordering; changing a card's kind after creation.

## Decisions

- **Pure draft module (`src/renderer/src/mcqDraft.ts`).** Holds the option list state (`{ options: {id, text}[], correct: id | null }`) and pure operations: add, remove, set text, choose correct, build from a card, convert to IPC input (dropping blank slots), check (wrapping `validateMcq`), and decide what Enter in option *i* does (`focus next` / `add` / `submit` / `none`). Stable ids rather than indexes keep React keys and the correct mark right when an option is removed. Alternative: state inline in the components; rejected because it cannot be tested without a DOM.
- **Shared component (`components/McqOptionsEditor.tsx`).** Renders the option rows (radio, text input, remove) and an Add option button, owns the focus of its inputs and exposes `focus(i)` through a ref so Write cards can move focus from the question. It calls `onSubmit` when the Enter rule says so. Card detail uses the same component with Enter-to-submit disabled except via the Save button.
- **Validation hint.** The hint is the list of `validateMcq` errors for the draft after dropping blank slots, shown under the editor whenever the draft is invalid; the submit button is disabled at the same time. The backend validates again, so a mismatch can only be stricter, never looser.
- **Card detail.** A card of kind `mcq` gets its own tab list (`Options`, `Mark history`, `Appeals`); an initial tab outside that list falls back to `Options`. The header hides Regenerate checks and Manual marking, and the needs-attention/repair notice is only rendered for free-text cards.

## Risks / Trade-offs

- [Hint shows "Write a question" before the user starts typing] → it is rendered as muted small text, not an error notice.
- [Enter in an `<input>` would natively submit the form] → option inputs always prevent default on Enter and route it through the Enter rule.
