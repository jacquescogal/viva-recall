## REMOVED Requirements

### Requirement: Notes and sibling cards
**Reason**: Notes existed only for reverse and cloze cards, which are no longer supported (R-040). Every card is now standalone.
**Migration**: The upgrade deletes every card of a note, then the notes themselves, after the pre-migration backup.

### Requirement: Creating a reverse card
**Reason**: Reverse cards are no longer supported (R-040).
**Migration**: Write two free-text cards, one per direction, if both are wanted.

### Requirement: Adding a reverse to an existing card
**Reason**: Reverse cards are no longer supported (R-040).
**Migration**: Write a second free-text card asking the other way.

### Requirement: Editing a note
**Reason**: Notes no longer exist (R-040); a card's text is edited on the card alone.
**Migration**: None.

### Requirement: Deleting cards of a note
**Reason**: Notes no longer exist (R-040).
**Migration**: None.

### Requirement: Duplicating a card of a note
**Reason**: Notes no longer exist (R-040); every copy is of a standalone card.
**Migration**: None.

### Requirement: One card per note in study queues
**Reason**: With no notes, no card is deferred for a sibling; queues hold every due card the limits admit.
**Migration**: None.

### Requirement: Rating a card buries its siblings for the day
**Reason**: With no notes, a card has no siblings to bury (R-040).
**Migration**: None; burying by hand is unchanged.

### Requirement: Undoing a rating unburies its siblings
**Reason**: Ratings no longer bury other cards, so undo has none to unbury.
**Migration**: None; undo still restores the rated card's schedule.

### Requirement: Ratings carry the local timezone
**Reason**: The offset was only used to date sibling burials, which no longer happen.
**Migration**: None; callers may still send it and it is ignored.

### Requirement: A new reverse card gets the card's tags
**Reason**: Reverse cards are no longer supported (R-040).
**Migration**: None.

### Requirement: Appeal question fixes on note cards
**Reason**: Note cards no longer exist (R-040); an ambiguous-question fix rewrites the card's own question only.
**Migration**: None.

### Requirement: Card page shows a card in a note as a plain card
**Reason**: No card belongs to a note any more, so the card page has no such card to show.
**Migration**: None.
