## ADDED Requirements

### Requirement: Fix expiry covers retests
The 5-minute expiry of a fixing marker SHALL be running from the moment the marker is set, including while a `keep_answer` or `edit_checks` retest is still waiting for its markability test.

#### Scenario: Retest hangs
- **WHEN** a `keep_answer` or `edit_checks` option is applied and its markability test hasn't finished after 5 minutes
- **THEN** the card needs attention with the reason "Fix didn't finish" and views are told the card changed

### Requirement: Stale fix generation is ignored
A check generation job or a `keep_answer`/`edit_checks` retest whose fix expired, or whose card's fix was re-applied after it started, SHALL NOT change the card when it later finishes or fails.

#### Scenario: Expired generation fails later
- **WHEN** a `regenerate` fix expired and its in-flight check generation later fails
- **THEN** the card keeps the reason "Fix didn't finish" and is not set to failed

#### Scenario: Expired generation succeeds after the fix is re-applied
- **WHEN** an expired fix is applied again and the old fix's check generation later succeeds
- **THEN** the card stays marked as fixing and no check set from the old generation becomes active

#### Scenario: Expired retest passes after the fix is re-applied
- **WHEN** a `keep_answer` fix expired during its retest, the fix is applied again, and the old retest later passes
- **THEN** the card stays marked as fixing by the new apply

#### Scenario: Expired retest fails after the fix is re-applied
- **WHEN** a `keep_answer` fix expired during its retest, the fix is applied again, and the old retest later fails
- **THEN** the card is left unchanged: still marked as fixing, with the reason "Fix didn't finish"

### Requirement: Duplicating a card being fixed
Duplicating a card that is being fixed SHALL create a copy queued for check generation with no status reason and no fixing marker, and SHALL leave the source card unchanged.

#### Scenario: Duplicate mid-fix
- **WHEN** the user duplicates a card that is marked as fixing and whose status is still needs attention
- **THEN** the copy is queued for check generation with no status reason and no fixing marker, and the source keeps its status, reason and marker
