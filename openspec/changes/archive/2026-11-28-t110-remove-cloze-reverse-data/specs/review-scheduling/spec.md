## ADDED Requirements

### Requirement: A rating changes only the rated card
A study rating (an automatically marked or multiple-choice answer, a manual rating, a self rating or an Easy upgrade) and its undo SHALL change the schedule, burial and review log of the rated card only; no other card SHALL be buried, unburied or deferred because of it. A rating's result SHALL not list other cards. Submitting an answer, a manual rating and a self rating MAY still be sent a trailing timezone offset, which SHALL be ignored.

#### Scenario: Undo touches only the rated card
- **GIVEN** two due free-text cards in one deck, one of them buried by hand until tomorrow
- **WHEN** the other card is rated Good and the rating is undone
- **THEN** the rated card's schedule returns to its state before, and the buried card stays buried until tomorrow with its schedule unchanged

#### Scenario: Rating buries nothing
- **GIVEN** two cards in one deck that are both due today
- **WHEN** one of them is rated
- **THEN** the other is still due today and not buried

#### Scenario: Every due card is queued
- **GIVEN** cards with the same question and answer swapped, both due now
- **WHEN** today's queue is built
- **THEN** both are queued
