## ADDED Requirements

### Requirement: Failed images are tried again
A card image shown as a "missing image" placeholder SHALL be loaded again when it is shown again: when its reference
changes to another image and back, and when the same image is stored again in this window (added or picked with the
same content hash). A placeholder SHALL NOT be retried on unrelated re-renders.

#### Scenario: Hash shown again after it failed
- **GIVEN** a reference whose image failed to load and shows the placeholder
- **WHEN** the reference changes to another image and then back, the file now existing
- **THEN** the image element for the first hash is rendered and loads

#### Scenario: Same image stored again
- **GIVEN** a placeholder shown for a hash whose file was missing
- **WHEN** that image is stored again in this window
- **THEN** the placeholder is replaced by the image, which loads
