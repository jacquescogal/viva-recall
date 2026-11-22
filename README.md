# Viva Recall

**Flashcards you answer in your own words, marked by a decision model you can argue with.**

Viva Recall is a desktop app for open-ended recall. You write a question and the answer you expect. An LLM turns your answer into small yes/no checks. When you study, a **decision model** ([Jev](https://docs.typesafe.ai) by TypeSafe) answers each check with a calibrated probability, and plain code turns those probabilities into a verdict. [FSRS](https://github.com/open-spaced-repetition/ts-fsrs) schedules the next review. If you disagree with a mark, an appeal agent talks it through with you and can fix the checks, but only if your previously settled answers still pass.

![Library: cards with status, due counts and a card held out of study](docs/screenshots/library.png)

## Why a decision model, not an LLM grader

Asking an LLM "is this answer correct?" on every review is slow, costly, hard to reproduce, and easy to argue with. Viva Recall splits the job three ways:

| Who | Does what | When |
|---|---|---|
| **LLM** (any provider) | Writes the yes/no checks from your answer, and handles appeals | Once per card, and on disputes |
| **Decision model** (Jev) | Answers each check: *"Does the answer say borrowing gets more expensive?"* → `p = 0.93` | Every review, in one request |
| **Code** | Bands each probability (yes / no / unsure) and applies the card's rule to reach a verdict | Every review, deterministically |

The judgment ("does this sentence say X?") is what decision models are good at: fast, cheap, and calibrated. The decision ("so is the answer correct?") stays in code, where it can be inspected and unit-tested as a truth table. The LLM is kept for the work that needs it: writing good checks, and reasoning with you when they're wrong.

```mermaid
flowchart LR
    A["You write<br/>question + answer"] --> G["LLM writes checks<br/>key points · misconceptions<br/>off-target · test answers"]
    G --> T{"Markability test<br/>do the test answers<br/>get their verdicts?"}
    T -- yes --> R[("Ready<br/>FSRS schedules it")]
    T -- no --> F["! Needs attention<br/>Fix with assistant"]
    F --> G
    R --> S["You answer<br/>from memory"]
    S --> J["Jev answers<br/>every check<br/>p(yes) each"]
    J --> D["Code decides<br/>correct / wrong / unsure"]
    D --> Q["FSRS rating<br/>Good / Again"]
    D -. dispute .-> P["Appeal agent<br/>7 outcomes"]
    P -. gated by regression bank .-> G
```

## How an answer is marked

Each card's checks are versioned data. One marker request per answer sends only the question and your answer as state, plus every check:

```mermaid
sequenceDiagram
    participant You
    participant App as Main process
    participant Jev as Jev (TypeSafe API)
    You->>App: answer "Loans get pricier, so people buy less…"
    App->>Jev: POST /v1/systemone<br/>state {question, learner_answer}<br/>questions {is_attempt, talks_to_marker, kp1, kp2, kp3, mc1, ot1}
    Jev-->>App: answers.kp1.noul = 0.93, kp2 = 0.88, mc1 = 0.04 …
    App->>App: band (≥0.7 yes, ≤0.3 no) → apply rule
    App->>App: FSRS: correct → Good, wrong → Again
    App-->>You: ✓ correct (or what was missing)
```

The verdict order, in code (`src/main/domain/decide.ts`):

1. The answer may contain instructions to the marker → **unsure**, always
2. Not a real attempt → **wrong**
3. A misconception check fires → **wrong**, with feedback on why
4. The rule is met (all groups, or "any N of M"; groups are any-of alternatives) → **correct**
5. Some key points passed → **wrong · incomplete**, listing what's missing
6. An off-target check fires → **wrong · answers a different question**

When a check lands between 0.3 and 0.7, the app works out the verdict with that check as both yes and no. If both give the same verdict, it stands. Only when the doubt could change the outcome is the answer **unsure**, and then you rate yourself or ask the appeal agent.

## Calibration: a health check, not curve fitting

A bundled set of 60 labelled answers (correct paraphrases, misconceptions, incomplete, off-target, blank, and attempts to instruct the marker) is run through the marker once:

- **Jev** uses TypeSafe's recommended thresholds (0.7 / 0.3) because its probabilities are already calibrated. The run is a health check: agreement for each verdict type, plus a list of borderline answers. In testing at 0.7 / 0.3, Jev credited 10 of 10 correct paraphrases, and never marked a wrong answer correct.
- **Laya** (open source, run locally, **experimental**) gets a threshold search, scored by *balanced* agreement, because its base checkpoints are uncalibrated. On the same set, zero-shot Laya credited at most 3 of 10 correct paraphrases:

  | Laya checkpoint | Correct credited | Wrong caught |
  |---|---|---|
  | english | 10% | 98% |
  | multilingual | 0% | 82% |
  | typed-decisions | 30% | 98% |

  Plain overall agreement hid this (70–87%), because most fixtures expect "wrong". That's why calibration scores per verdict.

## Fixing cards and disputing marks

**Fix with assistant.** A generated card must pass its own markability test before it can be studied. If it doesn't, or the generator suspects *your answer* is factually wrong (e.g. "Is Pluto a planet? → Yes"), the card gets a `!` and stays out of study. The assistant explains the problem in plain words and offers one-click fixes:

- correct the answer
- rewrite the question
- edit the checks
- keep my answer
- regenerate
- mark it myself

Nothing changes until you click.

**Appeals.** Dispute any mark and the appeal agent treats your card's answer as the authority, not how persuasive you are. Every appeal ends in exactly one outcome:

| Outcome | What changes |
|---|---|
| `learner_wrong` | Nothing; the agent explains why (the expected common case) |
| `marker_misjudged` | This mark is overridden |
| `paraphrase_rejected` | A check's criterion is broadened by principle, not by pasting your words |
| `unanticipated_answer` | An alternative check is added to an any-of group |
| `confusing_check` | A check is split or rewritten |
| `ambiguous_question` | The question is rewritten; earlier marks are flagged suspect |
| `answer_key_wrong` | Your answer is updated and the checks regenerated |

Any check edit must keep every **regression bank** answer at its settled verdict. That covers the generator's test answers and every previously disputed answer, so the checks can't quietly drift looser. When an appeal overturns a mark, the review log entry is superseded and the card's FSRS schedule is **replayed** from the start as if you'd been marked right at the time.

## Data model

SQLite, local. Check sets are immutable versions, the review log is append-only, and every mark records the check version and marker profile it used. An [interactive ERD](docs/diagrams/schema-erd.html) is in `docs/diagrams/`; the core:

```mermaid
erDiagram
    decks ||--o{ cards : contains
    cards ||--o{ check_sets : "versions of"
    cards }o--o| check_sets : "active version"
    cards ||--o{ bank_entries : "regression bank"
    cards ||--o| fsrs_cards : schedule
    cards ||--o{ marks : ""
    cards ||--o{ review_log : ""
    cards ||--o{ repair_sessions : ""
    check_sets ||--o{ marks : "marked with"
    marker_profiles ||--o{ marks : thresholds
    marks ||--o{ appeals : disputes
    marks |o--o{ review_log : ""

    cards {
        text question
        text answer
        text status
        bool manual_marking
    }
    check_sets {
        int version
        text author
        text fix_type
        json checks
        json markability
    }
    marks {
        text learner_answer
        json results
        text verdict
        bool overridden
        bool suspect
    }
    review_log {
        int rating
        text source
        json state_before
        json state_after
        text superseded_by
    }
    marker_profiles {
        text marker
        text model_version
        real t_yes
        real t_no
    }
```

## Architecture

```mermaid
flowchart LR
    subgraph Renderer["Renderer (React, untrusted)"]
        UI["Setup · Write · Study<br/>Card detail · Appeal · Repair"]
    end
    subgraph Main["Electron main process"]
        IPC["Typed IPC<br/>(zod-validated)"]
        Keys["KeyVault<br/>safeStorage"]
        Q["Generation queue"]
        M["Marking · decide()"]
        S["FSRS scheduler<br/>+ replay"]
        DB[("SQLite<br/>better-sqlite3")]
    end
    UI <--> IPC
    IPC --- Q & M & S
    Q & M & S --- DB
    Q -->|checks| LLM["LLM<br/>OpenAI-compatible<br/>or Anthropic"]
    M -->|Noul questions| Jev["Jev<br/>(or local Laya)"]
```

- **Keys never reach the renderer.** Every network call happens in the main process, and API keys are encrypted with the OS keychain (`safeStorage`).
- **Bring your own models.** Any OpenAI-compatible endpoint (OpenAI, Gemini's free tier, OpenRouter, Ollama…) or Anthropic, configured separately for the generator and the appeal agent.
- **Spec-driven.** Requirements live in [`openspec/specs/`](openspec/specs) (8 capabilities, 57 requirements with testable scenarios). The design decisions, including the ones changed by testing, are in the [archived change](openspec/changes/archive/2026-11-22-build-flashcard-marking-app/design.md).

![Setup wizard](docs/screenshots/setup-wizard.png)

## Getting started

Requirements: Node 20+, macOS (tested on Apple Silicon), a [TypeSafe](https://typesafe.ai) API key for Jev, and an LLM API key (OpenAI, Gemini, Anthropic, …).

```bash
npm install        # also rebuilds better-sqlite3 for Electron
npm run dev        # the setup wizard walks you through keys, a connection test and the health check
```

Other commands:

```bash
npm test           # 86 unit tests, run under Electron's Node
npm run typecheck
npm run dist:mac   # unpacked macOS build in dist/

# opt-in live checks against real services
TYPESAFE_API_KEY=… npm test -- jev.live
LAYA_LIVE_URL=http://127.0.0.1:8000 npm test -- laya.live
```

To try Laya (experimental), run it yourself, e.g. on Apple Silicon: `pip install "laya-mlx[serve]"`, then `LAYA_HOST=127.0.0.1 laya-mlx-serve`.

## Project layout

```
src/shared/      check-set schema (zod), domain types, IPC channel schemas
src/main/
  domain/        decide() verdict logic, FSRS scheduler with replay, marker wording
  marker/        Jev and Laya clients (POST /v1/systemone, Noul questions)
  llm/           OpenAI-compatible and Anthropic chat clients
  prompts/       generator, appeal and repair prompts (versioned)
  services/      generation queue, marking + regression gate, calibration, cards, study, appeals, repair
  db/            migrations and repository
src/preload/     contextBridge allow-list
src/renderer/    React UI
resources/fixtures/fixtures.json   60 labelled calibration answers
openspec/        specs and the archived design change
docs/            interactive diagrams and screenshots
```

---

Viva Recall is an independent project. It uses TypeSafe's public Jev API and is not affiliated with TypeSafe.
