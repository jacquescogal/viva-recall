## ADDED Requirements

### Requirement: Quality warnings on cloze cards
For a cloze card, the generator's message SHALL say to give a quality warning only when a gap of the passage has no single clear fill-in given the visible passage (an ambiguous gap, a hint that contradicts the answer), and never because the passage lacks context, dates, sources or qualifiers: the learner wrote it and sees all of it. Accuracy warnings SHALL be judged as for other cards. A cloze card whose checks pass with no warnings SHALL become ready.

#### Scenario: Cloze message limits quality warnings to the gap
- **WHEN** the generator's message for a cloze card is built
- **THEN** it says to warn only when a gap has no single clear fill-in, and never about missing context, dates, sources or qualifiers

#### Scenario: Cloze card without warnings becomes ready
- **GIVEN** a queued cloze card whose generated checks have no quality or accuracy warnings and pass their markability test
- **WHEN** its checks are generated
- **THEN** the card is ready and scheduled

#### Scenario: Other cards keep the standalone criteria
- **WHEN** the generator's message for a standalone card is built
- **THEN** it carries no cloze quality rule, and the system prompt still asks that a question make sense on its own
