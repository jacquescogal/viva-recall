# Spec Delta

## MODIFIED Requirements

### Requirement: Dispute any mark
The system SHALL let the user dispute any auto-marked review, and any `unsure` mark, from the review screen or from mark history. Disputing SHALL open an appeal chat with the appeal agent. Multiple-choice marks are the exception: they are marked by the chosen option, not by checks, and SHALL NOT be disputable.

#### Scenario: Dispute from review screen
- **WHEN** the user taps Dispute on a `wrong` verdict
- **THEN** an appeal chat opens for that mark

#### Scenario: Multiple-choice mark
- **WHEN** the user views a multiple-choice mark on the review screen or in mark history, or an appeal is requested for it
- **THEN** no Dispute action is offered, the request fails with a message saying multiple-choice marks can't be disputed, and no appeal is created
