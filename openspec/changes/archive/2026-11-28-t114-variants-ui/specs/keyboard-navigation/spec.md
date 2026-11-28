## ADDED Requirements

### Requirement: Question variants section by keyboard
Every control of the card page's Question variants section SHALL be reachable with Tab, with a visible focus ring.
Unavailable Generate, Recheck and Regenerate buttons SHALL stay focusable, say they are unavailable, and point to the
reason, so a keyboard user can find out why.

#### Scenario: Unavailable Generate is reachable
- **GIVEN** a card page with two fresh reworded questions
- **WHEN** the user Tabs through the Question variants section
- **THEN** Generate one more is reached, reports itself unavailable and is described by the limit message

### Requirement: Question variants focus after actions
After Generate, focus SHALL stay on Generate. After Delete or Regenerate,
focus SHALL go to Generate, or to the new reworded question's Delete after Regenerate. After a Recheck that makes it
fresh, focus SHALL go to that reworded question's Delete. Focus SHALL only be moved when it is still in the section or
on nothing in particular, so a call finishing never takes focus from where the user moved it. Each outcome SHALL be
announced in a polite status line.

#### Scenario: Regenerate by keyboard
- **GIVEN** a card page with a stale reworded question
- **WHEN** the user Tabs to its Regenerate and presses Enter
- **THEN** once the new one is made, focus is on the new reworded question's Delete and "Reworded question regenerated" is announced

#### Scenario: Focus moved away meanwhile
- **GIVEN** the user pressed Generate and then Tabbed out of the section
- **WHEN** the call finishes
- **THEN** focus stays where the user moved it

### Requirement: Question variants presses and announcements
The same outcome twice in a row in the Question variants section SHALL be announced again. A second press of a
button before its first request has started SHALL make no second request.

#### Scenario: Double press
- **WHEN** the user presses Generate one more twice in quick succession
- **THEN** one request is made

#### Scenario: Same outcome twice
- **WHEN** the user deletes two reworded questions one after the other
- **THEN** "Reworded question deleted" is announced after each

### Requirement: Keyboard walkthrough covers reworded questions
The e2e keyboard walkthrough SHALL, with the keyboard only, write a free-text card with "Also make 2 reworded
questions" checked (the stub generator answers), open its card page, see two reworded questions, edit the card's
answer, see them stale and regenerate one. Screenshots of the section with two reworded questions and with stale ones
SHALL be taken in light and dark.

#### Scenario: Walkthrough variants steps
- **WHEN** the e2e keyboard walkthrough runs
- **THEN** the variants steps pass in both themes and the `card-variants` and `card-variants-stale` shots exist
