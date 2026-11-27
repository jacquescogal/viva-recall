## ADDED Requirements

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
