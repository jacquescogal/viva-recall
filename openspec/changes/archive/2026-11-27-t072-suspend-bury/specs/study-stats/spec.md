# Spec Delta

## MODIFIED Requirements

### Requirement: Mature cards
The deck view SHALL show how many `ready` cards are mature, meaning their FSRS stability is at least 21 days, and how that count changed over the last 30 days, from each card's state at the end of each day. Suspended and buried cards SHALL count like any other ready card: pausing a card does not change how well it is known.

#### Scenario: Card matures
- **WHEN** a review raises a card's stability from 15 to 30 days
- **THEN** the mature count rises by one, and the trend shows the rise on that day

#### Scenario: Suspending a mature card
- **GIVEN** a mature card that has been mature for the last ten days
- **WHEN** the learner suspends it
- **THEN** the mature count and every day of the 30-day trend are unchanged

## ADDED Requirements

### Requirement: Suspended and buried cards in statistics
The due counts, the forecast calendar and the next-due date SHALL leave suspended cards out, and SHALL count a buried card from the local day its burial ends (or its due day, if later), as defined in **Suspended and buried cards in queues and counts**. Maturity SHALL keep suspended and buried cards (see **Mature cards**).

#### Scenario: Suspended card left out of due counts and the calendar
- **WHEN** one of two cards due today is suspended
- **THEN** the due count and today's calendar count are 1

#### Scenario: Buried card on the calendar
- **WHEN** a card due today is buried
- **THEN** it counts on tomorrow in the calendar, not today
