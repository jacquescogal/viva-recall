# card-media Specification

## Purpose

Stores the images that card text references, serves them to the app window through a protocol that can read
nothing but stored images, shows them on cards (or a placeholder when one is missing) and removes images no card
uses any more.

## Requirements

### Requirement: Image types and size
The app SHALL accept an image only when its bytes start with the signature of PNG, JPEG, GIF or WebP, whatever it claims to be, and only when it is at most 5 MB. SVG and every other type SHALL be refused. A refused image SHALL be reported with a readable message and SHALL leave nothing written.

#### Scenario: Bytes that only claim to be an image
- **WHEN** bytes that are not a PNG, JPEG, GIF or WebP (for example text, or an SVG document) are added as an image
- **THEN** the add is refused with a message saying the image type is not supported, and no file or row is written

#### Scenario: Image over the limit
- **WHEN** a PNG larger than 5 MB is added
- **THEN** the add is refused with the message "Image is larger than 5 MB", and no file or row is written

#### Scenario: Each allowed type accepted
- **WHEN** valid PNG, JPEG, GIF and WebP bytes are each added
- **THEN** each is stored with the matching type image/png, image/jpeg, image/gif or image/webp

### Requirement: Content-addressed storage
An accepted image SHALL be stored once, named by the SHA-256 of its bytes as 64 lowercase hexadecimal characters, in the media folder under the app's user-data folder, with one media row recording its type, size and when it was added. The file SHALL be written completely or not at all. Adding the same bytes again SHALL return the same hash, keep one file and one row, and refresh the row's added time.

#### Scenario: Same image added twice
- **WHEN** the same PNG bytes are added twice over IPC
- **THEN** both calls return the same hash, and the media folder holds one file and the media table one row for it

#### Scenario: Interrupted write leaves no image
- **WHEN** an image is being written
- **THEN** it is written to a temporary file and renamed into place, so the hash-named file is either absent or complete

### Requirement: Image protocol serves only stored images
The window SHALL load images only through `vr-media://m/<hash>`, where the hash is 64 lowercase hexadecimal characters with both a media row and a file. Such a request SHALL be answered with the image bytes, the stored type as Content-Type, `X-Content-Type-Options: nosniff` and a restrictive content security policy. Every other request SHALL get 404 and SHALL read no file.

#### Scenario: Stored image served
- **WHEN** the window requests vr-media://m/<stored hash>
- **THEN** it gets status 200, the image bytes, the stored Content-Type and X-Content-Type-Options: nosniff

#### Scenario: Unknown hash, traversal or other host
- **WHEN** the window requests vr-media://m/<hash with no row or no file>, vr-media://m/../study.db, an encoded traversal, a query string, or vr-media://<another host>/<stored hash>
- **THEN** it gets 404, and no file outside the media folder is read

### Requirement: Image protocol privileges
The vr-media scheme SHALL be registered before the app is ready as a standard, secure scheme. It SHALL NOT bypass the content security policy, SHALL NOT be reachable by fetch or cross-origin requests, and the window's content security policy SHALL allow it for images only.

#### Scenario: Images only
- **WHEN** the window's content security policy is read
- **THEN** `vr-media:` appears in img-src and in no other directive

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

### Requirement: Orphan sweep at start-up
At every start the app SHALL remove each stored image, file and row, that no card question, answer or multiple-choice option and no exam question or option snapshot references and that was added more than 24 hours ago. A referenced image SHALL be kept whatever its added time, including one restored from a backup, and an image added in the last 24 hours SHALL be kept, so an image in an unsaved draft survives a restart.

#### Scenario: Only the old unreferenced image is removed
- **WHEN** the start-up sweep runs with one image referenced by a card, one unreferenced image added more than 24 hours ago and one unreferenced image added in the last hour
- **THEN** only the old unreferenced image's file and row are removed

#### Scenario: References inside notes and code
- **WHEN** an old image was referenced only by a field of a note the upgrade deleted, and another old image only appears inside inline code in a card
- **THEN** the sweep removes both: deleted notes and code are not references

#### Scenario: References in options and exam snapshots
- **WHEN** an old image is referenced only by a multiple-choice card's option, and another only by an exam answer's option snapshot
- **THEN** the sweep keeps both images

#### Scenario: Restored images with old added times
- **GIVEN** a backup restored whose media rows were added more than 24 hours ago
- **WHEN** the first start-up sweep after the restore runs
- **THEN** the images the restored cards reference are kept and only unreferenced old ones are removed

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
