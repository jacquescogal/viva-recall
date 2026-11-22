## Context

`console-study/` is a new, empty project. The app is a single-user, local-first Electron desktop app. It uses three kinds of AI component, all configured by the user with their own keys:

- **Check generator (LLM):** turns a user-written question and answer into yes/no checks plus seeded test answers.
- **Marker (decision model):** answers each check with a probability. It is either Jev (hosted by TypeSafe; `POST https://api.typesafe.ai/v1/systemone`, bearer key) or Laya (open source, Apache-2.0, which the user runs themselves with `laya-serve`; it claims a compatible `POST /v1/systemone`).
- **Appeal agent (LLM):** works through disputed marks with the user and proposes one of seven structured outcomes.

Known marker behaviour that shapes the design:

- Jev reads literally and is weak at negation and counting. Content that addresses the marker can move its answers. Unrelated state lowers accuracy.
- Laya is described by its author as "a fast base to specialise, not a zero-shot decision engine". Its default probabilities are over-confident, and it can follow the label words instead of the criteria.

So every marker profile needs its own thresholds.

## Goals / Non-Goals

**Goals:**
- Marking is fast and cheap enough to run on every review and every edit (regression runs).
- Verdict logic lives in code, where it can be inspected and tested, and the marker only makes individual judgments.
- Criteria do not drift looser over time: every check edit is gated by a regression bank, and every change is versioned and attributable.
- Any marker, model, or LLM provider can be swapped without touching card data.
- Everything works offline except the AI calls the user configures, and with Laya the marking itself stays on the user's machine.

**Non-Goals:**
- Installing, bundling, or managing Laya (the user runs `laya-serve`).
- Generating cards from passages or documents (the user writes the question and answer).
- Sync, accounts, multiple users, or cloud backup.
- Optimizing FSRS parameters from the review log (the log is built so this can be added later).
- PatternAuditor (analysis of fix types across cards); v1 only records `fix_type`.
- Fine-tuning or fitting Laya through its own API (calibration is limited to thresholds in v1).

## Decisions

### D1. Electron + TypeScript + React, with every AI call in the main process
```
Renderer (React, untrusted)  ──typed IPC (contextBridge)──▶  Main process
  setup wizard, editor,                                       ├ KeyVault (safeStorage)
  review, appeal chat,                                        ├ GenerationQueue
  check editor, history                                       ├ MarkerClient (Jev | Laya)
                                                              ├ LlmClient (openai-compat | anthropic)
                                                              ├ Marking (verdict logic, pure)
                                                              ├ Scheduler (ts-fsrs, pure)
                                                              └ Db (better-sqlite3)
```
- **Why:** API keys must never reach the renderer, because the Jev key is a plain bearer token. Keeping all network and database work in main also lets the queue keep running if the renderer reloads.
- **Alternative considered:** calling APIs from the renderer. Rejected, because the keys would be exposed in DevTools.
- **Tooling:** `electron-vite` for builds, `contextIsolation: true`, `nodeIntegration: false`, and a single preload exposing a typed API. IPC payloads are validated with zod.

### D2. SQLite via better-sqlite3, migrations in code
- **Why:** it's synchronous and fast, and it's the standard choice for Electron main processes. The database lives at `app.getPath('userData')/study.db`. Migrations are numbered SQL files applied at startup inside a transaction.
- **Alternative considered:** sql.js (WASM). Rejected, because it is slower and has to load and persist the whole database file manually.
- **Packaging:** better-sqlite3 needs `electron-rebuild` (handled by electron-builder's `install-app-deps`).

### D3. Data model (core tables)
```
decks(id, name, created_at)
cards(id, deck_id, question, answer, status, manual_marking, active_check_set_id,
      status_reason, created_at, updated_at)
      status ∈ queued | generating | ready | needs_attention | failed
check_sets(id, card_id, parent_id, version, author, fix_type, prompt_version, json,
           markability_passed, saved_anyway, created_at)        -- immutable
bank_entries(id, card_id, answer, expected_verdict, source, created_at)
      source ∈ seeded | user | appeal
marker_profiles(id, marker, model_version, t_yes, t_no, calibrated_at, report_json)
marks(id, card_id, check_set_id, marker_profile_id, learner_answer, results_json,
      verdict, subtype, reason, overridden, suspect, created_at)
fsrs_cards(card_id PK, state_json, due_at)
review_log(id, card_id, mark_id, rating, source, state_before_json, state_after_json,
           reviewed_at, superseded_by)
appeals(id, mark_id, transcript_json, proposal_json, fix_type, final_verdict,
        old_check_set_id, new_check_set_id, created_at, closed_at)
generation_jobs(id, card_id, attempt, status, error, created_at, updated_at)
settings(key PK, value_json)                 -- agent configs (keys stored separately)
secrets(name PK, ciphertext BLOB)            -- safeStorage-encrypted
```
- Check sets are stored as JSON, validated by a zod schema. They are only read or written whole, and versions are immutable.

### D4. Check set JSON (generator output contract)
```json
{
  "key_points": [{ "id": "kp1", "instructions": "Does `learner_answer` say …?",
                   "criteria": { "true": "…", "false": "…" } }],
  "misconceptions": [{ "id": "mc1", "instructions": "…", "criteria": {…}, "why_wrong": "…" }],
  "off_target": [{ "id": "ot1", "instructions": "…", "criteria": {…} }],
  "rule": { "groups": [{ "any_of": ["kp1"] }, { "any_of": ["kp2a", "kp2b"] }],
            "min_groups": 2 },
  "test_answers": [{ "answer": "…", "expected": "correct | wrong", "category":
                     "paraphrase | misconception | incomplete | off_target" }],
  "quality_warnings": ["string"]
}
```
- **Why any-of groups instead of `must_pass` + `min_passed`:** the `unanticipated_answer` appeal outcome needs a way to add an alternative answer, and groups express both "all of" and "any N of" with one rule.
- **Test answer verdicts:** expected verdicts are `correct` or `wrong`. "Incomplete" is a category of wrong test answer, not a separate verdict, which matches the decision that incomplete counts as wrong.
- **Validation:** semantic checks beyond the schema (rule IDs exist, each key point is in exactly one group, ID prefixes are unique) run in code.

### D5. Generator prompt is adapted from the passage-based prompt
- **What changes:** the authority moves from "the passage" to "the card's answer, written by the learner". The prompt keeps the Jev-specific writing rules (one judgment per check, no negation or counting, concrete `true`/`false` criteria, link-style checks for causal answers).
- **What's added:**
  - `quality_warnings`, judged against the question rubric (single focus, self-contained, checkable)
  - the `test_answers` requirements
- **Where it lives:** one module, `src/main/prompts/`, versioned with a prompt version ID stored on each generated check set.

### D6. One marker interface; Laya reached through the same wire format
```ts
interface Marker {
  id(): Promise<{ marker: 'jev' | 'laya'; modelVersion: string }>;
  noul(state: { question: string; learner_answer: string },
       checks: Record<string, Check>): Promise<Record<string, number>>; // p(yes)
}
```
- **Jev:** POST with `model: <pinned version>`, `Authorization: Bearer`.
- **Laya:** POST to `<baseUrl>/v1/systemone` with no key. The model version is read from `GET /models`.
- **First spike:** verify that Laya's request and response schema really matches. If it differs, a small translation layer goes inside `LayaMarker`; nothing else changes.
- **Failures:** errors are typed (`MarkerUnavailable`, `MarkerAuthError`, `MarkerBadResponse`) and never turn into probabilities.
- **Alternative considered:** Laya's native `/predict` or the `laya-ts` ONNX runtime. Deferred, because the user runs Laya, and a compatible HTTP API keeps one code path.

### D6a. Laya spike findings (task 3.1, laya-mlx 0.8.1 on Apple Silicon, 2026-11-22)
- **Wire format matches Jev.** `POST /v1/systemone` accepted the app's exact request (state `{question, learner_answer}`, Noul questions with `criteria.true/false`). With `LAYA_JEV_STRICT=1` the response is exactly `{model, answers: {<id>: {type: "noul", noul}}, usage}`. No translation layer is needed.
- **No `/models` route** (404), and the response's `model` is the generic `laya-rl-agent`. The server auto-routes each request among the checkpoints `english`, `multilingual` and `typed-decisions`, and each gives different probabilities.
  - **Decision:** the app pins a checkpoint with the request's `model` field (new setting `marker.layaModel`, default `english`).
  - **Profile key:** `<checkpoint>@<revision>`, with the revision read from `GET /health` (`local` when the server reports none).
- **Zero-shot accuracy is too low to auto-mark.** The full fixture suite was run on each checkpoint (60 answers). Overall agreement looked acceptable (70–87%), but correct paraphrases were rarely credited:

  | Checkpoint | Thresholds (yes / no) | Correct credited | Wrong caught | Balanced |
  |---|---|---|---|---|
  | english | 0.5 / 0.5 | 10% | 98% | 69% |
  | multilingual | 0.8 / 0.25 | 0% | 82% | 58% |
  | typed-decisions | 0.5 / 0.5 | 30% | 98% | 76% |

  This matches the Laya author's note that the base models are "a fast base to specialise, not a zero-shot decision engine".
- **Consequence for calibration (D7, changed):**
  - Threshold search now maximizes *balanced* agreement (the mean of per-verdict agreement) instead of overall agreement, because a marker that rejects everything otherwise scores well.
  - The low-agreement warning fires when any verdict class is below 80%.
  - The report shows per-verdict agreement.
- **Follow-up (not in this change):** Laya supports fitting on labelled answers. The regression bank and fixtures are exactly that data, so a later change could fine-tune or fit a Laya checkpoint per user.

### D7. Calibration is a threshold search over fixture probabilities
- **Jev: health check, not a threshold search (decided 2026-11-22).** Jev's probabilities are already calibrated, so it uses TypeSafe's recommended 0.7/0.3. The 60-fixture run reports agreement per verdict and lists *borderline* fixtures (a check between 0.3 and 0.7). Why the search was dropped for Jev:
  - Searching thresholds on 60 clear-cut fixtures fitted run-to-run noise. Repeated runs gave different "best" pairs (0.5/0.5, then 0.5/0.45 on a lucky 100% run).
  - Fitting thresholds to particular cases is a yellow flag in TypeSafe's own guidance.
  - Thresholds change only on evidence from the user's own regression bank.
- **Laya (experimental): threshold search,** as below, because its probabilities are not calibrated.
- **Process:** run every fixture once and cache the raw probabilities, then search `t_no ∈ [0.05..0.5]`, `t_yes ∈ [0.5..0.95]` in 0.05 steps.
- **Scoring:** for each pair, compute per-verdict agreement and the unsure rate; pick by max balanced agreement (mean over expected verdicts); ties go to the pair closest to 0.7/0.3, then the narrower band. (Preferring the narrowest band collapsed Jev's first calibration to 0.5/0.5, removing the unsure band.)
- **Cost:** marker calls happen once, and the search runs locally.
- **Fixtures:** 10 cards × 6 answers (60 labelled answers) across economics, biology, computing, history and physics, stored as JSON in `resources/fixtures/`. Grow this set if agreement estimates prove noisy.
- **Why verdict agreement rather than per-check accuracy:** the verdict is what the user experiences, and per-check expectations are reported only for diagnosis.
- **Profile key:** `(marker, model_version)`. Changing either needs a new profile.

### D8. Verdict logic is a pure function
- **Signature:** `decide(checkSet, probabilities, thresholds) → { verdict, subtype, reason, bands }`.
- **What it encodes:** the eight-step order from the answer-marking spec, with no I/O.
- **Who uses it:** study marking, Run checks, the markability test, the regression gate, and calibration all call it.
- **Tests:** unit-tested as a truth table.

### D9. Generation queue in main, persisted through generation_jobs
- **Behaviour:**
  - concurrency of 2 (configurable)
  - exponential backoff on 429 and 5xx (honouring `retry-after`)
  - one repair retry with validation errors on invalid output
  - jobs survive restarts (`generating` → `queued` on boot)
- **Pipeline per job:** generate → validate → save check set v1 → seed bank → markability test (marker call per test answer) → set status.
- **Progress:** pushed to the renderer over an IPC event channel.
- **Why not worker threads:** the work is network-bound, so async in main is enough.

### D10. LLM client: two provider adapters
- **Adapters:**
  - OpenAI-compatible Chat Completions (`baseUrl`, `model`, `apiKey`), covering OpenAI, Gemini (`…/v1beta/openai/`), OpenRouter, Ollama and LM Studio
  - Anthropic Messages
- **Generator output:** uses JSON mode or a response format where the provider supports it, and falls back to "return only JSON" plus extraction. Zod validation always runs.
- **Appeal agent:** a chat that ends with a fenced ```` ```proposal ```` JSON block, parsed and zod-validated in code. (Implementation note: one format for every provider instead of native tool calls; free-tier and local OpenAI-compatible servers vary in tool support.)
- **Alternative considered:** the Vercel AI SDK. Possible, but the two hand-written adapters are small and avoid a dependency on provider abstractions. This can be revisited.

### D11. FSRS with ts-fsrs and replay from the review log
- **Library:** `ts-fsrs` (open-spaced-repetition), the TypeScript equivalent of the PyPI `fsrs` package, so no Python is needed.
- **Storage:** FSRS card state is stored as JSON.
- **Overrides:** a supersede-and-replay function rebuilds state from `createEmptyCard(created_at)` by applying every non-superseded log entry in `reviewed_at` order.
- **Why replay instead of patching:** it gives correct results for overrides in the middle of the history, and keeps the log fit for future parameter optimization.

### D12. Appeal flow
```
open appeal ─▶ agent receives full context (D3 rows + bank + past appeals)
           ─▶ chat ─▶ agent calls propose_outcome{fix_type, final_verdict, edits?}
           ─▶ edits? ─yes─▶ build draft check set ─▶ regression gate ─▶ results to agent+user
           │                                          fail → agent revises (max 3) or user Save anyway
           ─▶ user confirms ─▶ apply: new version / override + replay / suspect flags / answer edit
           ─▶ add disputed answer to bank (source=appeal) ─▶ close
```
- **System prompt:** encodes the seven outcomes, says `learner_wrong` is expected to be the most common, treats the answer key as the authority, and forbids pasting the learner's words into criteria.

### D13. Card repair assistant (added 2026-11-22)
- **Why:** flagged cards showed internal detail ("marker unsure on mc1") and expected the user to navigate tabs. A chat that explains and offers one-click fixes is easier.
- **Reuse:** the same pattern as appeals (D12). That means an LLM chat, a fenced JSON block parsed and zod-validated in code, an explicit user click to apply, and a regression gate for check edits. It reuses the appeal agent's model config, so there is no new setup.
- **Authority differs from appeals.** The appeal agent must defend the answer key. The repair agent may say the answer key looks wrong, but changing it is only ever an option the user clicks.
- **Options, not a single proposal:** the agent ends a message with ```` ```options ```` holding 1–4 options, each a button.
- **Storage:**
  - migration 2 adds `repair_sessions(id, card_id, check_set_id, transcript_json, options_json, applied_action, created_at, closed_at)`
  - and `check_sets.markability_json`, the last markability run, so the agent can see which test answer failed and every check's probability
- **Check-set author:** repair edits are saved with `author = 'user'` (the user clicked them) and `fix_type = 'repair:<action>'`. This avoids rebuilding `check_sets` to widen its author CHECK constraint.
- **Generator changes made alongside:**
  - `accuracy_warnings`: a likely factual error is reported, but the checks still follow the user's answer
  - an incomplete test answer is required only when the rule has two or more groups; on single-fact cards it was contrived and caused false flags
  - prompt version bumped

## Risks / Trade-offs

- **[Laya's `/v1/systemone` isn't actually Jev-compatible]** → Spike first (task 3.1). A translation layer goes inside `LayaMarker`, so no other code changes.
- **[Laya zero-shot accuracy is too low for literal checks]** → Calibration shows the agreement rate and warns below 80%. The user can switch cards to manual marking, or switch marker.
- **[Free-tier LLMs return malformed JSON or hit rate limits]** → Zod validation plus one repair retry, backoff, a visible `failed` state, and a retry action. The queue concurrency is configurable down to 1.
- **[Criteria drift looser through appeals]** → The regression-bank gate, seeded misconception answers, Save anyway being recorded on the version, and `fix_type` logging for later analysis.
- **[The user is both answer-key author and disputant]** → The agent treats the answer key as the authority. Changing the key needs the explicit `answer_key_wrong` outcome, which regenerates the checks and runs the gate again.
- **[Markability test costs marker calls on every generation]** → 3–5 calls per card. Jev is cheap per token and Laya is free, and the test catches unmarkable cards before study.
- **[Answers that address the marker]** → The standard `talks_to_marker` check routes them to `unsure`.
- **[Calibration overfits a small fixture set]** → Coarse 0.05 grid, a tie-break toward the narrowest band, and agreement on the user's own bank reported separately during recalibration.
- **[better-sqlite3 native module build issues across platforms]** → Use electron-builder `install-app-deps` and test packaged builds on macOS first.

## Migration Plan

This is a new app, so there is nothing to migrate. Schema migrations are numbered and applied at startup. The app should keep backward-compatible JSON readers for check sets: add a `schema_version` to check-set JSON now.

## Open Questions

- What is the exact Laya `/v1/systemone` request and response shape and model ID reporting? (Resolved by the spike.)
- Should we expose Laya's own `route`/`abstain` output as an extra unsure signal on top of the thresholds? (Wait until after the spike.)
- Should a cap on appeal-agent auto-revisions (proposed: 3) be configurable?
- Fixture suite content: which subjects, and who writes the labelled answers? (Proposed: we write them by hand, following the rubric.)
