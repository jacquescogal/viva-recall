## ADDED Requirements

### Requirement: Bury and suspend the current study card
During a study session the Study screen SHALL offer "Bury" and "Suspend" for the card shown, before it is answered and on its result. Either one SHALL bury the card (in the learner's time zone) or suspend it, then take every presentation of it out of the session, dropping its retries so the progress total shrinks, and show the next card, or the summary when none is left. If the request fails, the error SHALL be shown and the session left as it was.

#### Scenario: Bury an unanswered card
- **GIVEN** a 5-card session showing card 2, unanswered
- **WHEN** the learner activates "Bury"
- **THEN** card 2 is buried until the next local day, card 3 is shown, and the progress text reads "Question 2 of 4"

#### Scenario: Suspend a retry
- **GIVEN** card 1 of a session was rated Again, so its retry was queued
- **WHEN** the retry is shown and the learner activates "Suspend"
- **THEN** card 1 is suspended, it is not shown again in the session, and the total no longer counts it

#### Scenario: Last card set aside
- **WHEN** the last card left in the session is suspended
- **THEN** the session summary is shown

#### Scenario: Request fails
- **WHEN** burying the current card fails
- **THEN** the error is shown, and the same card and progress stay shown

### Requirement: A set-aside card in the session record
A presentation of a buried or suspended card that was already rated SHALL keep its summary entry; an unrated presentation SHALL be left out of the summary. The card's ratings SHALL no longer be offered by Undo rating, while other cards' ratings stay undoable. Burying or suspending SHALL not itself be undone by Undo rating. The summary SHALL show how many cards were buried and suspended in the session, leaving out a count of zero.

#### Scenario: Undo skips the suspended card
- **GIVEN** card 1 was rated Again and card 2 rated Good, and then card 1's retry was suspended
- **WHEN** the learner chooses Undo rating
- **THEN** card 2's rating is undone, and card 1's rating is not offered afterwards

#### Scenario: Rated then buried
- **WHEN** a card's result is rated Good and the learner then activates "Bury", and the session ends
- **THEN** the summary counts the card as recalled and reads "Buried: 1"

#### Scenario: Unanswered card skipped
- **WHEN** an unanswered card is suspended and the session ends
- **THEN** the summary does not count the card as reviewed and reads "Suspended: 1"
