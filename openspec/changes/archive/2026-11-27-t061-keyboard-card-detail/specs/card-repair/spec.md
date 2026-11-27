# Spec Delta

## ADDED Requirements

### Requirement: Repair chats keep keyboard focus
The repair chat and the question rework chat SHALL move focus to their reply box when it appears after opening, unless the user has moved focus elsewhere, and back to it after each reply when focus was in the chat or on nothing in particular. The card page's "Fix with assistant" button SHALL stay enabled while its chat is open, and pressing it then SHALL move focus into the chat's reply box.

#### Scenario: Open from the keyboard
- **WHEN** the user presses Enter on "Fix with assistant" and the chat's reply box appears
- **THEN** focus is in the reply box

#### Scenario: After a reply
- **WHEN** the user sends a message with the Send button and the assistant replies
- **THEN** focus is in the reply box

### Requirement: Esc closes a repair chat
Esc with focus in a repair chat, on the button that opened it, or on nothing in particular SHALL close the chat and nothing else. Closing a chat SHALL return focus to the button that opened it when that button is still shown and enabled.

#### Scenario: Esc closes the chat
- **WHEN** focus is in the chat's reply box and the user presses Esc
- **THEN** the chat closes and focus is on "Fix with assistant"

#### Scenario: Esc on Write cards
- **WHEN** the question rework chat is open on Write cards after a card was written, and the user presses Esc in its reply box
- **THEN** the chat closes and the writing session does not end

### Requirement: Repair options are reachable without a shortcut
Every option's Apply (or "Use this question") button SHALL be reachable with Tab, and after Apply finishes without leaving the page, focus SHALL be on that option's Apply button. Apply SHALL have no keyboard shortcut of its own (no Ctrl/Cmd+Enter), as with Save anyway.

#### Scenario: Apply blocked by the regression bank
- **WHEN** the user activates an option's Apply with Enter and the regression bank blocks it
- **THEN** focus is on that option's Apply button and Apply anyway follows it in Tab order

#### Scenario: No Apply shortcut
- **WHEN** the chat offers options and the user presses Ctrl+Enter (⌘↵ on macOS) in the reply box
- **THEN** no option is applied
