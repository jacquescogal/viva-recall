## ADDED Requirements

### Requirement: Tag fields read tag text alike
Write cards' Tags field, the card page's Tags field and the Library's bulk Add tag and Remove tag panels SHALL read typed tag text the same way under the tag rules, so text breaking a rule gets the same message in each. The bulk Add tag panel SHALL apply the per-card tag limit; the bulk Remove tag panel SHALL accept any number of tags. A bulk panel with no tag typed SHALL ask for one.

#### Scenario: Same message in the bulk panel as in Write cards
- **GIVEN** the text "ok" followed by a tag longer than 40 characters
- **WHEN** it is applied in the Library's bulk Add tag panel
- **THEN** the panel shows the same message Write cards shows for that text, and no card changes

#### Scenario: Remove takes any number of tags
- **GIVEN** selected cards and 21 tags typed in the bulk Remove tag panel
- **WHEN** the learner presses Enter
- **THEN** the 21 tags are removed from the selected cards with no tag-count error

#### Scenario: Nothing typed
- **WHEN** the learner presses Enter in a bulk tag panel with no tag typed
- **THEN** the panel asks for a tag and no card changes
