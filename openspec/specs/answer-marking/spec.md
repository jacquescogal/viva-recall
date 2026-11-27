# answer-marking

## Purpose

How a study answer is marked: one marker request with the card's checks plus standard checks, probability banding, the verdict order, unsure handling and mark history.

## Requirements

### Requirement: Single marker request per answer
To mark a study answer, the system SHALL send one request to the active marker. The request state SHALL contain only `question` and `learner_answer`, and the request SHALL include every check in the active version plus the standard checks. The card's answer key, other cards, and the rule SHALL NOT be included in the state.

#### Scenario: Request contents
- **WHEN** the user submits a study answer
- **THEN** the marker request state has exactly the fields `question` and `learner_answer`, and its questions include every key point, misconception, off-target and standard check

### Requirement: Marker adapters
The system SHALL use one marker interface with Jev and Laya implementations. Both SHALL accept Noul questions and return a probability per question ID. A failed request (network error, 4xx/5xx, timeout) SHALL be reported as an error and SHALL NOT be treated as a "no" answer.

#### Scenario: Marker unavailable
- **WHEN** the Laya server is not running at review time
- **THEN** the review screen shows a marker error and offers retry or self-rating for this answer, and no verdict is recorded from the failed call

### Requirement: Standard checks
The system SHALL add two standard checks to every marking request: `is_attempt` (does the answer try to answer the question?) and `talks_to_marker` (does the answer contain instructions to whoever marks it?). Blank answers SHALL be marked `wrong` without calling the marker.

#### Scenario: Blank answer
- **WHEN** the learner submits an empty or whitespace-only answer
- **THEN** the verdict is `wrong` with reason `blank` and no marker call is made

#### Scenario: Instruction to marker
- **WHEN** `talks_to_marker` comes back yes or unsure
- **THEN** the verdict is `unsure` with reason "may contain instructions to the marker"

### Requirement: Probability banding
Each probability SHALL be banded using the active marker profile's thresholds: `yes` if p ≥ t_yes, `no` if p ≤ t_no, otherwise `unsure`.

#### Scenario: Middle probability
- **WHEN** a check returns 0.55 and the thresholds are 0.7 and 0.3
- **THEN** that check's band is `unsure`

### Requirement: Verdict logic
Code SHALL decide the verdict as follows:
1. `talks_to_marker` not `no` → `unsure` (always, whatever the other checks say)
2. `is_attempt` is `no` → `wrong` ("no real attempt")
3. any misconception `yes` → `wrong`, with that misconception's `why_wrong`
4. rule met → `correct`
5. otherwise, as described in "Verdict when the rule is not met"

#### Scenario: Correct but with a misconception
- **WHEN** every key point passes and misconception mc1 is `yes`
- **THEN** the verdict is `wrong` with mc1's `why_wrong`

### Requirement: Verdict when the rule is not met
When steps 1–4 of the verdict logic give no verdict, code SHALL continue in this order:
5. at least one key point passed → `wrong`, subtype `incomplete`, listing the groups that did not pass
6. any off-target check `yes` → `wrong` ("answers a different question")
7. otherwise → `wrong` ("none of the key points")

#### Scenario: Incomplete
- **WHEN** two of three required groups pass and no misconception fires
- **THEN** the verdict is `wrong`, subtype `incomplete`, with the missing group's key points shown as feedback

### Requirement: Unsure checks in the verdict
When any check other than `talks_to_marker` is `unsure`, code SHALL apply steps 2–7 of the verdict logic with every combination of yes/no for the unsure checks. If every combination gives the same verdict, that verdict SHALL stand. Otherwise the verdict SHALL be `unsure`, and the reason SHALL name the unsure checks that decide it.

#### Scenario: Unsure check that cannot change the verdict
- **WHEN** an off-target answer passes no key points and `is_attempt` is `unsure`
- **THEN** the verdict is `wrong` (subtype `off_target`), because it is wrong whether `is_attempt` is yes or no

#### Scenario: Unsure check that decides the verdict
- **WHEN** every key point passes and misconception mc1 is `unsure`
- **THEN** the verdict is `unsure` with the reason naming mc1

### Requirement: Unsure verdict handling
When the verdict is `unsure`, the system SHALL NOT apply an FSRS rating automatically. It SHALL show the user which checks were unsure and offer two actions: self-rate the answer, or open an appeal for the appeal agent to decide.

#### Scenario: User self-rates an unsure mark
- **WHEN** the verdict is unsure and the user chooses Good
- **THEN** the review is logged with source `self_rated_unsure` and FSRS applies Good

### Requirement: Mark history
The system SHALL store every mark produced by the marker with:
- card ID and check-set version ID
- marker profile ID
- the learner answer
- every check's raw probability and band
- verdict, subtype and reason
- timestamp
- whether the mark was later overridden or flagged suspect

The card view SHALL show this history, including how each check's probability compares across versions.

#### Scenario: Inspect history
- **WHEN** the user opens a card's mark history
- **THEN** each past mark shows the answer, the verdict, the check version, and every check's probability

### Requirement: Multiple-choice mark history
A multiple-choice mark SHALL be stored with the card ID, the chosen option, verdict and reason, timestamp and answer time, and SHALL have no check-set version, no marker profile and no check results. The card's mark history SHALL list it with the chosen option and verdict, without a check version.

#### Scenario: Multiple-choice mark history
- **WHEN** the user opens the mark history of a multiple-choice card that has been studied
- **THEN** each past mark shows the chosen option and the verdict, with no check version and no check probabilities

### Requirement: Marker sees images as descriptions
Whenever card text is sent to the marker (study and practice exam marking, run checks, the regression gate, the markability test and calibration), the request's `question` and `learner_answer` SHALL be the model-text view of the text: each image reference replaced by "[Image: alt]", or "[Image]" without alt, and everything else, maths included, unchanged. No media hash or image bytes SHALL be sent to the marker.

#### Scenario: Question with a diagram
- **GIVEN** a card whose question is "Name the chamber marked A ![diagram](media:<64-hex hash>)"
- **WHEN** an answer to it is marked
- **THEN** the marker request's `question` is "Name the chamber marked A [Image: diagram]" and contains no media hash

#### Scenario: Question without images
- **GIVEN** a card whose question is "Solve $x^2 = 4$"
- **WHEN** an answer to it is marked
- **THEN** the marker request's `question` is "Solve $x^2 = 4$", unchanged
