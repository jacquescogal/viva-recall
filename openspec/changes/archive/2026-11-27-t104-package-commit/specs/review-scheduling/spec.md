## ADDED Requirements

### Requirement: Replaying imported review history
The system SHALL replay a package card's review log through its FSRS scheduler in time order from an empty state at
the first answer: only answers (button 1-4 of a learning, review, relearning or filtered entry) are replayed, manual
reschedules and other entries skipped; scheduler-v1 learning and relearning buttons 2 and 3 become Good and Easy.
Each replayed entry SHALL carry its states before and after, its time and its answer time capped at 5 minutes.

#### Scenario: Three answers on three days
- **GIVEN** a review log of Again, Good and Good on three days
- **WHEN** it is replayed
- **THEN** there are three entries, each entry's state after is the next entry's state before, and the final due
  date is after the last answer

#### Scenario: Replay is deterministic
- **WHEN** the same review log is replayed twice with the same parameters, fuzz on
- **THEN** both replays give identical entries and final state

#### Scenario: Entries that are not answers
- **GIVEN** a review log with a manual reschedule, an entry with button 0 and an entry of an unknown type
- **WHEN** it is replayed
- **THEN** none of them is replayed

#### Scenario: Older scheduler learning answers
- **GIVEN** a scheduler-v1 collection's learning entries with buttons 2 and 3
- **WHEN** they are replayed
- **THEN** they are replayed as Good and Easy

### Requirement: Imported review-log entries
Review-log entries brought in by a package import SHALL have the source 'imported' and no mark. Undo, Easy upgrades
and appeal overrides SHALL refuse them with a readable error; statistics, retention, the study history and leech
status SHALL count them like other reviews. Upgrading the database SHALL keep every existing review-log entry and
still accept every existing source.

#### Scenario: Undo of an imported entry refused
- **WHEN** undo is asked for an imported entry
- **THEN** it is refused with a readable error and the card and log are unchanged

#### Scenario: Imported reviews counted
- **GIVEN** a card whose imported history has reviews in the last 30 days
- **WHEN** the study statistics are read
- **THEN** those reviews are counted

#### Scenario: Database upgrade keeps the log
- **GIVEN** a database whose review log holds entries of every existing source
- **WHEN** it is upgraded
- **THEN** every entry is kept unchanged with its indexes, every existing source is still accepted, 'imported' is
  accepted and an unknown source is refused
