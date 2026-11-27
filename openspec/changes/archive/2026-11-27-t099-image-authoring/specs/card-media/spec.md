## MODIFIED Requirements

### Requirement: Images shown on cards
A card's image reference SHALL be shown as the image loaded from `vr-media://m/<hash>`, with the reference's alt text as the image's alternative text. When the image cannot be loaded, a "missing image" placeholder showing the alt text SHALL be shown instead, and the rest of the screen SHALL keep working. When a shown reference changes to another image, the new image SHALL be tried straight away, never showing the previous image's placeholder.

#### Scenario: Image shown
- **WHEN** a card whose question references a stored image is displayed
- **THEN** the image is shown with its alt text as alternative text

#### Scenario: Missing image
- **WHEN** a card showing ![x](media:<hash>) whose file was deleted is displayed
- **THEN** a "missing image" placeholder with the alt text "x" is shown and the screen's other controls keep working

#### Scenario: Reference changed after a missing image
- **GIVEN** a placeholder shown for a missing image
- **WHEN** the shown reference changes to a stored image (for example in an editor's preview)
- **THEN** the first render after the change shows the new image, not the placeholder
