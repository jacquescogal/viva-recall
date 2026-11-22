## 1. Project scaffold

- [x] 1.1 Scaffold an Electron + React + TypeScript app with `electron-vite` in `console-study/` (`contextIsolation: true`, `nodeIntegration: false`)
- [x] 1.2 Add dependencies: `better-sqlite3`, `ts-fsrs`, `zod`, `vitest`, `electron-builder`; configure `install-app-deps` for native rebuilds
- [x] 1.3 Create a typed preload bridge and IPC router with zod-validated payloads
- [x] 1.4 Set up vitest for main-process pure modules, and an `npm test` script

## 2. Storage

- [x] 2.1 Implement a migration runner (numbered SQL files, applied in a transaction at startup) and open the database at `userData/study.db`
- [x] 2.2 Write the initial migration: decks, cards, check_sets, bank_entries, marker_profiles, marks, fsrs_cards, review_log, appeals, generation_jobs, settings, secrets
- [x] 2.3 Write the check-set zod schema (with `schema_version`) and semantic validators: rule IDs exist, each key point is in exactly one group, IDs are unique
- [x] 2.4 Implement a repository layer for cards, check-set versions (immutable inserts), bank entries, marks, and the review log

## 3. Marker clients

- [x] 3.1 Spike: run `laya-serve` locally, send a Jev-shaped `/v1/systemone` Noul request, record any schema differences and how `/models` reports the model ID; write the findings into design.md
- [x] 3.2 Define the `Marker` interface and typed errors (`MarkerUnavailable`, `MarkerAuthError`, `MarkerBadResponse`)
- [x] 3.3 Implement `JevMarker` (bearer auth, pinned model, retry on 429 honouring `retry-after`)
- [x] 3.4 Implement `LayaMarker` (base URL, no key, translation layer if the spike finds differences)
- [x] 3.5 Write contract tests for both adapters against recorded fixture responses

## 4. Verdict logic

- [x] 4.1 Implement the `band(p, thresholds)` helper and standard checks (`is_attempt`, `talks_to_marker`) in one wording module
- [x] 4.2 Implement the pure `decide(checkSet, probabilities, thresholds)` with the eight-step order and any-of group rule evaluation
- [x] 4.3 Write truth-table unit tests covering every spec scenario in answer-marking and the rule scenarios in marking-checks
- [x] 4.4 Implement `markAnswer(card, answer)`: short-circuit blank answers, one marker request with only `question` and `learner_answer` in state, persist the mark with all probabilities and the profile ID

## 5. Settings and setup wizard

- [x] 5.1 Implement KeyVault using `safeStorage` (encrypt and store in `secrets`; the renderer only sees masked values)
- [x] 5.2 Implement the LLM client adapters: OpenAI-compatible Chat Completions and Anthropic Messages, with a JSON-output helper
- [x] 5.3 Implement connection tests for the marker and each agent, with per-agent pass/fail and the provider error
- [x] 5.4 Build the wizard UI: marker choice (Jev key + pinned version / Laya URL with start instructions), per-agent provider/model/key, "same for all agents", data-sharing disclosure, test and save
- [x] 5.5 Gate the main app on completed setup; add a settings screen that edits the same config and triggers recalibration when the marker or model changes

## 6. Marker calibration

- [x] 6.1 Write the fixture suite (~15 cards × 6 labelled answers: paraphrase, misconception, incomplete, off-target, blank/IDK, marker-instruction) in `resources/fixtures/`
- [x] 6.2 Implement a calibration runner: one marker pass that caches raw probabilities, then a grid search over (t_no, t_yes), picking by max agreement and then the narrowest unsure band
- [x] 6.3 Persist marker profiles keyed by (marker, model_version) with the report JSON; require calibration before auto-marking
- [x] 6.4 Build the calibration UI: progress, chosen thresholds, agreement and unsure rates, disagreeing fixtures, low-agreement (<80%) warning, accept or switch marker
- [x] 6.5 Add recalibration that includes the user's own bank entries, with separate agreement for fixtures and for the user's data

## 7. Card authoring and generation

- [x] 7.1 Write the generator prompt module (adapted from the passage prompt: the user's answer is the authority, Jev writing rules, test_answers, quality_warnings) with a prompt version ID
- [x] 7.2 Implement the generation queue: persisted jobs, concurrency 2, backoff, one repair retry with validation errors, resume on boot
- [x] 7.3 Implement the pipeline: generate → validate → save check set v1 → seed bank → markability test → set status `ready`/`needs_attention`/`failed` with a reason
- [x] 7.4 Build the card editor: deck select, question/answer, submit-and-clear, live queue status list
- [x] 7.5 Build the session review screen grouped by status, with progress until the queue drains
- [x] 7.6 Add the `!` indicator and reason wherever cards are listed; actions: edit & regenerate, edit checks, toggle manual marking
- [x] 7.7 Implement the manual-marking toggle (on → ready; off → rerun the markability test if not yet passed)
- [x] 7.8 Make editing a ready card's question or answer force regeneration, with a "keep schedule / reset schedule" choice

## 8. Check editor, regression bank, Run checks

- [x] 8.1 Build the check viewer/editor: key points, any-of groups (move between groups), misconceptions, off-target, rule `min_groups`, bank entries
- [x] 8.2 Implement the regression gate: mark every bank entry under the draft version, diff verdicts, block activation on disagreement unless Save anyway (recorded on the version)
- [x] 8.3 Build the Run checks panel: sample answer → per-check probability and band, rule outcome, verdict; works on drafts; no side effects; "uncalibrated" label when using defaults
- [x] 8.4 Allow adding bank entries manually (source `user`)

## 9. Review scheduling

- [x] 9.1 Implement the scheduler module around `ts-fsrs`: init on ready, apply rating, persist state JSON and due_at
- [x] 9.2 Implement the due-queue query (only `ready` and due, in the selected decks, ordered by due date)
- [x] 9.3 Implement the append-only review log with before/after state and rating source
- [x] 9.4 Implement supersede-and-replay from the initial card state, with unit tests for overriding the latest and an earlier review
- [x] 9.5 Build the study screen: question → answer input → verdict with feedback (why_wrong / missing points) → Easy upgrade on correct; manual cards show the answer key and four rating buttons
- [x] 9.6 Handle unsure verdicts: show the unsure checks, offer self-rate or appeal, apply no rating until resolved; handle marker errors with retry or self-rate

## 10. Grade appeals

- [x] 10.1 Write the appeal agent system prompt (seven outcomes, answer key as authority, learner_wrong expected most often, principle-not-paste rule) and the `propose_outcome` tool schema
- [x] 10.2 Implement the appeal session: build context, run the chat loop, parse proposals, apply the tool call or JSON fallback
- [x] 10.3 Run the regression gate on proposals that edit checks; feed results back to the agent; cap auto-revisions at 3
- [x] 10.4 Implement the apply step for each fix_type: no change / override + replay / new check version / suspect flags / answer edit + regenerate
- [x] 10.5 Add the disputed answer to the bank with the final verdict (source `appeal`); persist the appeal record
- [x] 10.6 Build the appeal chat UI with a proposal card (fix_type, verdict, diff of check changes, gate results) and Confirm / Reject-and-continue

## 11. History and polish

- [x] 11.1 Build the card mark-history view: answer, verdict, check version, per-check probabilities, overridden/suspect flags, comparison across versions
- [x] 11.2 Build the card appeal-history view
- [x] 11.3 End-to-end manual test on macOS with Jev (Laya is experimental; see D6a): setup → calibrate → author 5 cards → study → dispute → override → verify the schedule replay
- [x] 11.4 Package a macOS build with electron-builder and confirm better-sqlite3 loads in the packaged app

## 12. Card repair assistant and generator fixes

- [x] 12.1 Generator: add `accuracy_warnings` to the check-set schema and prompt; flag cards with them as needs_attention ("Your answer may be wrong: …")
- [x] 12.2 Require an incomplete test answer only when the rule has two or more groups; bump the generator prompt version
- [x] 12.3 Migration 2: `repair_sessions` table and `check_sets.markability_json`; store the markability run on each check set
- [x] 12.4 Repair agent prompt and options schema (correct_answer, rewrite_question, edit_checks, keep_answer, regenerate, manual_marking)
- [x] 12.5 RepairService: open (agent speaks first), send, apply option (with gate for edit_checks), persist sessions; unit tests
- [x] 12.6 IPC channels and "Fix with assistant" chat UI on flagged/failed cards, with option buttons and resulting status

