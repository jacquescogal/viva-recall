## ADDED Requirements

### Requirement: Fixing marker while a repair is processed
Applying a `correct_answer`, `rewrite_question`, `regenerate`, `keep_answer` or `edit_checks` option SHALL mark the card as being fixed (regenerating for `regenerate`), with the time it started; `manual_marking` and a blocked apply set no marker. The marker SHALL clear when processing reaches a result (ready, or needs attention with the new reason), and views SHALL update without a manual refresh.

#### Scenario: Correcting the answer marks the card
- **WHEN** the user applies a `correct_answer` option
- **THEN** the card is marked as fixing while its checks are regenerated and retested

#### Scenario: Regenerate is marked as regenerating
- **WHEN** the user applies a `regenerate` option
- **THEN** the card is marked as regenerating

#### Scenario: Retest is marked while it runs
- **WHEN** the user applies a `keep_answer` option and the markability test is running
- **THEN** the card is marked as fixing until the test finishes

#### Scenario: Marker clears with the result
- **WHEN** a fixing card's regenerated checks pass the markability test
- **THEN** the marker clears and the card is ready

#### Scenario: Marker clears with a new reason
- **WHEN** a fixing card's regenerated checks fail the markability test
- **THEN** the marker clears and the card needs attention with the new reason

### Requirement: Unfinished fixes expire
A fix that fails SHALL return the card to needs attention with the reason "Fix didn't finish" followed by the error. A marker still set 5 minutes after it was set SHALL expire while the app runs, and a marker older than 5 minutes SHALL expire when the app starts: the card returns to needs attention with the reason "Fix didn't finish", and the card's pending check generation is dropped, so it can be fixed again.

#### Scenario: Generation fails during a fix
- **WHEN** check generation fails for a card being fixed
- **THEN** the card needs attention with a reason starting "Fix didn't finish"

#### Scenario: Fix times out
- **WHEN** a card has been marked as fixing for 5 minutes without a result
- **THEN** the card needs attention with the reason "Fix didn't finish" and no generation for it is pending

#### Scenario: App closed mid-fix
- **WHEN** the app was closed while a card was being fixed and is started more than 5 minutes later
- **THEN** the card needs attention with the reason "Fix didn't finish"

#### Scenario: Recent fix survives a restart
- **WHEN** the app restarts 1 minute after a fix was applied
- **THEN** the card is still marked as fixing, and expires when 5 minutes have passed since the fix

### Requirement: Fixing cards on the Write cards screen
The Write cards screen's session list SHALL group a card being fixed with the cards still generating, tagged "Fixing…" (or "Regenerating…"), and not under "Needs attention" or "Failed".

#### Scenario: Fixing card during a retest
- **WHEN** a card written in this session is being fixed and its status is still needs attention
- **THEN** it is listed under "Still generating" with "Fixing…", and "Needs attention" does not list it

## MODIFIED Requirements

### Requirement: After applying an option
When an apply succeeds, the app SHALL navigate to the Library and show a flash message naming the applied option and, if checks are being regenerated, that the card will be retested. The card SHALL show "Fixing…" (or "Regenerating…") while its fix is processed, so the flash and the card agree. When an `edit_checks` apply is blocked, the user SHALL stay in the chat, which shows the verdicts that would flip and "Apply anyway".

#### Scenario: Apply sends the user to the Library
- **WHEN** the user applies `correct_answer`
- **THEN** the app shows the Library with "Applied: <option label> · new checks are being generated", the card's row shows "Fixing…", and the row updates live to ready (or needs attention with the new reason) when processing finishes

#### Scenario: Blocked apply stays in the chat
- **WHEN** an `edit_checks` apply would flip the verdict of a disputed answer
- **THEN** the user stays in the repair pane, which lists the flipped answer and offers "Apply anyway"

#### Scenario: Card detail while fixing
- **WHEN** the user opens a card that is being fixed
- **THEN** its header shows "Fixing…" and no "needs attention" notice or "Fix with assistant" button is shown
