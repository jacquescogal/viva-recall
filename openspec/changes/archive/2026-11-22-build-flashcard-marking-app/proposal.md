## Why

Open-ended flashcards make learners produce ideas from memory, which builds deeper recall than multiple choice. But marking yourself is unreliable ("I basically said that"), and asking a full LLM to mark every review is slow, costly, and inconsistent. We want a local desktop app where the user writes the question and answer, an LLM turns that answer into small yes/no checks, and a fast decision model (Jev, a paid API, or Laya, an open-source model the user runs locally) marks each answer. Code then combines those yes/no answers into a verdict that FSRS uses for scheduling. When the user disagrees with a mark, a stronger LLM talks it through with them and can fix the checks, without the criteria slowly drifting looser.

## What Changes

- New Electron desktop app in `console-study/`, storing all data in a local SQLite database. No backend server.
- **Setup wizard**: the user chooses a marker: Jev via a TypeSafe API key (recommended; the app is calibrated and tuned against Jev), or, as an experimental option, Laya at a local server URL the user runs themselves, and sets the provider, model and API key for each LLM agent (check generator, appeal agent). Any OpenAI-compatible endpoint works, including Gemini's free tier. Keys are encrypted with OS key storage and never reach the renderer.
- **Marker calibration**: a fixture suite that ships with the app runs through the chosen marker and picks the yes/no probability thresholds for that marker and model version. Thresholds are stored as a marker profile, and every mark records the profile it used.
- **Card authoring with background generation**: the user writes Q/A cards while a queue generates checks in the background. Each generated card is immediately tested against its own seeded test answers (the markability test). Cards that fail are flagged `!` as needing attention and stay out of study until the user edits and regenerates them or switches them to manual marking.
- **Marking checks as versioned, editable data**: key points (with "any of" alternative groups), misconceptions, off-target checks, a marking rule, and a regression bank of answers with settled verdicts. The user can view and edit checks, and a **Run checks** button marks any sample answer and shows each check's probability. Every edit creates a new version and must be tested against the regression bank.
- **Answer marking**: one marker request per answer, sending the question, the user's answer and every check, plus standard checks (is this a real attempt? does it address the marker?). Code bands the probabilities and applies the rule to reach `correct`, `wrong` (including incomplete), or `unsure`. Per-card mark history stores every check's probability and the check version used.
- **Review scheduling** with FSRS (`ts-fsrs`): verdicts map to ratings, manual-marking cards use Again/Hard/Good/Easy, and an append-only review log lets the app replay a card's schedule when an appeal overturns a mark.
- **Card repair assistant**: a "Fix with assistant" chat on any card that needs attention or failed to generate. The assistant explains the problem in plain words (including a likely factual error in the user's own answer), then offers 2–4 one-click fixes: correct the answer, rewrite the question, edit the checks, replace bad test answers, keep the answer as written, or switch to manual marking. Fixes apply only when the user clicks one, and the card is retested.
- **Grade appeals**: a chat with the appeal agent that ends in exactly one of seven outcomes (learner was wrong; marker misjudged a clear check; valid paraphrase rejected; valid answer nobody anticipated; check is confusing; question ambiguous; answer key wrong). Any check edit must pass the regression bank. Each outcome logs a `fix_type`.

## Capabilities

### New Capabilities
- `setup-wizard`: first-run and settings flow for choosing a marker, setting provider/model/key per agent, testing connections, and storing keys securely.
- `marker-calibration`: fixture suite, threshold search, marker profiles, and recalibration when the marker or model version changes.
- `card-authoring`: creating and editing cards, the background generation queue, the markability test, the needs-attention `!` state, and the manual-marking toggle.
- `marking-checks`: the check schema (key points with any-of groups, misconceptions, off-target checks, rule, test answers), validating generator output, check versioning, user editing, the regression bank, and Run checks.
- `answer-marking`: marker adapters (Jev, Laya), standard checks, probability banding, verdict logic, and per-card mark history.
- `review-scheduling`: FSRS scheduling, the due queue, verdict→rating mapping, manual self-rating, the review log, and replaying a schedule after an overturned mark.
- `card-repair`: the repair chat for needs-attention and failed cards, its context, its one-click fix options, and how each option is applied and retested.
- `grade-appeals`: the dispute chat, the seven appeal outcomes, edits gated by the regression bank, marking earlier marks as suspect, and `fix_type` logging.

### Modified Capabilities
<!-- None: this is a new project with no existing specs. -->

## Impact

- New codebase: Electron (main + preload + renderer), TypeScript, React, Vite (`electron-vite`).
- New dependencies: `better-sqlite3`, `ts-fsrs`, `zod`, an OpenAI-compatible HTTP client, `vitest`.
- External services, all chosen and paid for by the user: TypeSafe API (Jev), a user-run Laya `laya-serve` on localhost, and any OpenAI-compatible or Anthropic LLM endpoint.
- Data goes out to external services: card questions, answers and the user's study answers are sent to the LLM providers and the marker the user configured. The setup wizard must say this clearly.
