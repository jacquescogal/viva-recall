## MODIFIED Requirements

### Requirement: Attention filter
When any shown card needs attention, the Library SHALL show the count of such cards. Turning on "Needs attention only" SHALL limit the table to `needs_attention` and `failed` cards. A card being fixed by the repair assistant SHALL not count as needing attention, in the Library count and the navigation's Library count, and SHALL not be listed by "Needs attention only". Cards queued or generating checks (after an import, From notes or writing a card) SHALL not count as needing attention.

#### Scenario: Filter to flagged cards
- **WHEN** two cards need attention and the user turns on "Needs attention only"
- **THEN** only those two cards are listed

#### Scenario: Fixing card left out
- **WHEN** two cards need attention and one of them is being fixed
- **THEN** the Library says one card needs attention, and "Needs attention only" lists only the other

#### Scenario: Queued cards left out
- **WHEN** imported cards are queued for check generation
- **THEN** they show as queued and are not counted as needing attention

## ADDED Requirements

### Requirement: Fixing tag on card rows
A Library card row SHALL show "Fixing…" (or "Regenerating…") in its status cell, without the flagged reason, while the card is being fixed, and SHALL switch to the card's status when the fix finishes or expires, without a manual refresh.

#### Scenario: Row while fixing
- **WHEN** a card that needed attention is being fixed
- **THEN** its row shows "Fixing…" and not "needs attention"

#### Scenario: Row after the fix
- **WHEN** the fix finishes and the card becomes ready
- **THEN** its row shows "ready" without the user reloading the Library
