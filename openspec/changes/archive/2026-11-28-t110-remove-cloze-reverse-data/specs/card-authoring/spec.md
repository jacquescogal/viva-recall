## MODIFIED Requirements

### Requirement: Preview the card draft
Each editor with image fields SHALL have a Preview toggle that, while on, shows the draft of each field drawn as the card will show it (formatting, maths and images) and follows edits as they are typed. Turning the preview off SHALL hide it; the draft text is unchanged either way.

#### Scenario: Preview shows the pasted image
- **GIVEN** Write cards with an image pasted into the Question
- **WHEN** the user turns Preview on
- **THEN** the preview shows the image loaded from the store, and maths in the Answer drawn as maths

#### Scenario: Cloze preview
- **WHEN** Preview is on in Write cards with a Question holding `{{c1::Paris}}`
- **THEN** the preview shows the text as written, as ordinary text, with nothing filled in or highlighted
