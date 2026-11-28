## REMOVED Requirements

### Requirement: Cloze passage syntax
**Reason**: Cloze cards are no longer supported (R-040). No part of the app reads gap syntax any more; text holding `{{c1::…}}` is ordinary text.
**Migration**: Existing cloze cards are deleted by the upgrade, after the pre-migration backup. Write the fact as a free-text question and answer instead.

### Requirement: Cloze card text
**Reason**: Cloze cards are no longer supported (R-040); no card's text is derived from a passage.
**Migration**: None; the upgrade deletes every cloze card.

### Requirement: Creating cloze cards
**Reason**: Cloze cards are no longer supported (R-040); the app has no way to create them.
**Migration**: Write free-text or multiple-choice cards.

### Requirement: Previewing a cloze passage
**Reason**: Cloze cards are no longer supported (R-040); there is no passage to preview.
**Migration**: None.

### Requirement: Editing a cloze note
**Reason**: Cloze notes no longer exist (R-040).
**Migration**: None; the upgrade deletes every cloze note and its cards.

### Requirement: Cloze cards are edited through their note
**Reason**: Cloze cards no longer exist (R-040), so neither direct edits nor repair or appeal fixes can reach one.
**Migration**: None.

### Requirement: Replacing a passage's hidden texts
**Reason**: Cloze passages no longer exist (R-040); no appeal or repair fix rewrites one.
**Migration**: None.
