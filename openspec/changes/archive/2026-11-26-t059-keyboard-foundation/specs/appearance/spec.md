# Spec Delta

## ADDED Requirements

### Requirement: Every focusable control shows keyboard focus
Every button, tab, link, disclosure summary and other focusable element SHALL show a visible focus ring when it receives keyboard focus, in light and dark themes and in forced-colours mode (where the ring uses the system highlight colour). Sidebar and tab buttons SHALL draw the ring inside their box so it is never clipped. The radio-group, checkbox and existing button ring shapes SHALL stay as they are. A screen heading that receives focus after a screen change SHALL not show a ring.

#### Scenario: Sidebar button
- **WHEN** a sidebar button receives keyboard focus in the light or dark theme
- **THEN** a solid accent focus ring is drawn around it, inside the sidebar

#### Scenario: Tab button
- **WHEN** a tab button (for example on a card's page) receives keyboard focus
- **THEN** a visible focus ring is drawn around it

#### Scenario: Forced colours
- **WHEN** forced-colours mode is active and a sidebar button has keyboard focus
- **THEN** its focus ring uses the system highlight colour

#### Scenario: Existing ring shapes
- **WHEN** a segmented option or checkbox receives keyboard focus
- **THEN** its ring is the same rounded, offset ring as before this change
