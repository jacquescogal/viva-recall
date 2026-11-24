# Spec Delta

## ADDED Requirements

### Requirement: Multiple-choice cards in study
Due multiple-choice cards SHALL be part of the study queue and study-ahead together with free-text cards, ordered by due date. The due counts shown for decks and on the Study screen, the forecast and the maturity figures SHALL count exactly the cards a study session would present.

#### Scenario: Due multiple-choice card in a study session
- **WHEN** a deck has a due free-text card and a due multiple-choice card and the user starts studying it, now or ahead
- **THEN** the session contains both cards

#### Scenario: Due counts agree with the session
- **WHEN** a deck has one due free-text card and one due multiple-choice card
- **THEN** the deck's due count and the Study screen's due count are both 2, and the forecast counts both cards

### Requirement: Shuffled options in study
Each time a multiple-choice card is presented in a study session, its options SHALL be shown in a fresh random order, each numbered by its displayed position. The order SHALL NOT reveal which option is correct.

#### Scenario: Shown twice across sessions
- **WHEN** the same multiple-choice card is presented in two study sessions
- **THEN** each session shuffles its options independently, and the submitted choice is marked by which option it is, not by where it was shown

### Requirement: Choosing and submitting an option
While a multiple-choice card is shown, the user SHALL choose an option by clicking it or pressing its number, and SHALL submit the chosen option with Submit or Enter. Submitting SHALL be impossible until an option is chosen, and choosing another option before submitting SHALL replace the choice.

#### Scenario: Nothing chosen
- **WHEN** a multiple-choice card is shown and the user presses Enter without choosing an option
- **THEN** nothing is submitted

#### Scenario: Change the choice
- **WHEN** the user clicks one option and then another, then submits
- **THEN** the second option is submitted

### Requirement: Deterministic multiple-choice marking
Submitting a multiple-choice answer SHALL be marked by comparing the chosen option with the card's correct option, without any marker request and without needing a calibrated marker. A correct choice SHALL get verdict `correct` and rating Good, with the usual one-tap Easy upgrade; a wrong choice SHALL get verdict `wrong` and rating Again. The same rule SHALL be reusable wherever multiple-choice answers are marked.

#### Scenario: Correct option
- **WHEN** the user picks the correct option of a due multiple-choice card and submits
- **THEN** the verdict is `correct`, FSRS gets Good, and no marker request is made

#### Scenario: Easy upgrade
- **WHEN** the result of a correct choice is shown and the user presses That was easy
- **THEN** the Good rating is replaced by Easy

#### Scenario: Wrong option
- **WHEN** the user picks a wrong option and submits
- **THEN** the verdict is `wrong`, FSRS gets Again, and no marker request is made

#### Scenario: Option removed mid-session
- **WHEN** the chosen option no longer exists on the card because the card was edited after the session started
- **THEN** submitting fails with a readable message and no mark or rating is recorded

### Requirement: Multiple-choice answers are recorded
Each submitted multiple-choice answer SHALL be stored as a mark holding the chosen option's text, the verdict and the answer time, with no check-set version and no marker profile, and SHALL add a review-log entry with source `auto` linked to that mark. The answer time SHALL run from when the question is shown until submit.

#### Scenario: Mark and log entry
- **WHEN** the question was shown for 12 seconds before the user submitted a choice
- **THEN** a mark with the chosen option and verdict is stored, and a review-log entry with source `auto` links to it, both recording about 12 seconds

#### Scenario: Mark history
- **WHEN** the user opens a multiple-choice card's mark history after studying it
- **THEN** each past choice is listed with its verdict and time, without a check version

### Requirement: Multiple-choice result
After a multiple-choice answer is submitted, the result SHALL show the verdict, highlight the correct option, and mark the chosen option when it was wrong. The rating SHALL already be applied, so Next SHALL be available, and That was easy SHALL be offered after a correct choice.

#### Scenario: Wrong choice result
- **WHEN** the user picks a wrong option and submits
- **THEN** the correct option is highlighted, the chosen option is shown as wrong, the rating is Again, and Next has focus

### Requirement: Multiple-choice marks cannot be disputed
A multiple-choice mark SHALL NOT be disputable: the study result and the card's mark history SHALL NOT show Dispute for it, and opening an appeal on it SHALL fail with a message saying multiple-choice marks can't be disputed.

#### Scenario: No Dispute on the result
- **WHEN** a multiple-choice result is shown, correct or wrong
- **THEN** no Dispute action is shown

#### Scenario: Appeal refused
- **WHEN** an appeal is requested for a multiple-choice mark
- **THEN** it fails with a readable message and no appeal is created

### Requirement: Multiple-choice cards ignore manual marking in study
A multiple-choice card SHALL always be marked by its options in study, even if manual marking is turned on for it.

#### Scenario: Manual marking on
- **WHEN** manual marking is on for a multiple-choice card and the user submits a choice
- **THEN** the choice is marked as correct or wrong and rated automatically

## REMOVED Requirements

### Requirement: Multiple-choice cards are held out of study for now
**Reason**: Study now presents and marks multiple-choice cards (T-008).
**Migration**: Due multiple-choice cards join study sessions automatically; see "Multiple-choice cards in study".
