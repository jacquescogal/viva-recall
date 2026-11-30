# keyboard-navigation

## Purpose

Lets the user write cards, study, and dispute marks using only the keyboard, with predictable default focus and guards that stop fast typing from skipping feedback or recording unintended ratings.

## Requirements

### Requirement: Enter advances through card writing
On the Write cards screen, pressing Enter in the Question field SHALL move focus to the Answer field, and pressing Enter in the Answer field SHALL submit the card. Shift+Enter in either field SHALL insert a newline. Enter SHALL do nothing while the focused field is empty or whitespace-only.

#### Scenario: Enter moves from question to answer
- **WHEN** the Question field contains text and the user presses Enter in it
- **THEN** focus moves to the Answer field and no newline is inserted

#### Scenario: Enter submits from answer
- **WHEN** the Question and Answer both contain text, a deck is selected, and the user presses Enter in the Answer field
- **THEN** the card is submitted exactly as if the Submit button were pressed

#### Scenario: Shift+Enter inserts a newline
- **WHEN** the user presses Shift+Enter in the Question or Answer field
- **THEN** a newline is inserted and focus does not move

#### Scenario: Enter on an empty field does nothing
- **WHEN** the focused Question or Answer field is empty or whitespace-only and the user presses Enter
- **THEN** focus does not move and nothing is submitted

#### Scenario: Enter in answer with empty question
- **WHEN** the Answer has text, the Question is empty, and the user presses Enter in the Answer field
- **THEN** nothing is submitted and focus moves to the Question field

### Requirement: Rapid card writing loop
After a card is submitted, the Question and Answer fields SHALL be cleared, the selected deck SHALL stay selected, and focus SHALL return to the Question field.

#### Scenario: Ready for the next card
- **WHEN** a card is submitted from the keyboard
- **THEN** both fields are empty, the deck is unchanged, and the Question field has focus

#### Scenario: Reaching the deck picker
- **WHEN** the Question field has focus and the user presses Shift+Tab
- **THEN** focus moves to the deck picker, which can be operated with the keyboard

### Requirement: Esc ends the writing session
On the Write cards screen, Esc SHALL end the writing session and show the session review, provided at least one card has been written this session. On the session review, Enter or Esc SHALL return to writing with focus in the Question field. An Esc that closes the open deck picker SHALL only close the picker.

#### Scenario: Esc shows the session review
- **WHEN** at least one card was written this session and the user presses Esc on the Write cards screen
- **THEN** the session review is shown

#### Scenario: Esc with no cards written
- **WHEN** no card has been written this session and the user presses Esc
- **THEN** nothing happens

#### Scenario: Back to writing
- **WHEN** the session review is shown and the user presses Enter or Esc
- **THEN** the writing form returns with focus in the Question field

#### Scenario: Esc closes the deck picker only
- **WHEN** the deck picker is open and the user presses Esc
- **THEN** the picker closes and the writing session does not end

### Requirement: Keyboard study start and finish
On the study deck screen, Start session SHALL have focus when the screen opens, and Enter SHALL start the session while Start or nothing in particular has focus. On the session-complete or nothing-due screen, Back SHALL have focus and Enter SHALL go back to the deck screen. Enter on any other focused control SHALL activate that control instead.

#### Scenario: Start with Enter
- **WHEN** the study deck screen is shown, the deck picker is closed, and the user presses Enter
- **THEN** the study session starts with the selected decks

#### Scenario: Another control has focus
- **WHEN** a different control, such as a sidebar button or the deck picker, has focus and the user presses Enter
- **THEN** that control is activated and the session does not start

#### Scenario: Finish with Enter
- **WHEN** the session-complete screen is shown and the user presses Enter
- **THEN** the deck screen is shown

### Requirement: Enter submits a study answer
While answering a free-text card, the answer field SHALL have focus, Enter SHALL submit the answer, and Shift+Enter SHALL insert a newline. Enter while the answer is empty or whitespace-only SHALL do nothing. While answering a multiple-choice card there is no answer field: Enter SHALL submit the chosen option, and SHALL do nothing while no option is chosen.

#### Scenario: Submit with Enter
- **WHEN** the answer field contains text and the user presses Enter
- **THEN** the answer is submitted for marking

#### Scenario: Multi-line answer
- **WHEN** the user presses Shift+Enter in the answer field
- **THEN** a newline is inserted and nothing is submitted

#### Scenario: Focus on each new card
- **WHEN** a new free-text card is shown in a study session
- **THEN** the answer field has focus

#### Scenario: Submit a chosen option with Enter
- **WHEN** a multiple-choice card is shown, an option is chosen, and the user presses Enter
- **THEN** the chosen option is submitted

### Requirement: Arrow keys move between result actions
Once a result is shown, its available actions SHALL form one row. Left and Right arrows SHALL move focus to the previous and next action, stopping at the ends of the row, and Enter SHALL activate the focused action.

#### Scenario: Move and activate
- **WHEN** a correct result shows That was easy, Dispute and Next, Next has focus, and the user presses Left then Enter
- **THEN** Dispute is activated

#### Scenario: Stops at the end
- **WHEN** the last action in the row has focus and the user presses Right
- **THEN** focus stays on the last action

### Requirement: Next is the default result action
When a result is shown and Next is available, Next SHALL have focus, so Enter moves to the next card.

#### Scenario: Correct or wrong answer
- **WHEN** a correct or wrong verdict is shown and its rating has been applied
- **THEN** Next has focus and Enter moves to the next card

#### Scenario: After rating
- **WHEN** the user applies a rating on a result that had no rating yet
- **THEN** Next appears and has focus

#### Scenario: Back from a dispute
- **WHEN** the user closes the dispute screen and returns to the study result
- **THEN** Next has focus if it is available

### Requirement: No default rating
When a result needs the user to rate (unsure verdict, self-marking, or marker error), no action SHALL be activated by Enter until the user moves focus with the arrow keys or presses a rating key.

#### Scenario: Unsure verdict
- **WHEN** an unsure verdict is shown and the user presses Enter without first pressing an arrow or number key
- **THEN** no rating is recorded and no action is activated

#### Scenario: Arrow then Enter
- **WHEN** an unsure verdict is shown and the user presses Right to focus Good, then Enter
- **THEN** Good is recorded

### Requirement: Number keys rate
Wherever rating buttons are shown, keys 1, 2, 3 and 4 SHALL apply Again, Hard, Good and Easy respectively. Number keys SHALL do nothing when no rating buttons are shown or while a text field has focus, except while a multiple-choice card is being answered, where they choose an option instead.

#### Scenario: Rate with a number key
- **WHEN** a self-marked result is shown and the user presses 3
- **THEN** Good is recorded and Next appears with focus

#### Scenario: No rating buttons
- **WHEN** a correct verdict is shown and the user presses 1
- **THEN** nothing happens

#### Scenario: After a multiple-choice result
- **WHEN** a multiple-choice result is shown and the user presses 1
- **THEN** no option is chosen and no rating is recorded

### Requirement: Guard against accidental activation
For about 300 ms after a result appears, Enter and number keys SHALL be ignored. A key press that is an auto-repeat from a held key SHALL never activate an action, submit, or move focus between fields.

#### Scenario: Double Enter
- **WHEN** the user presses Enter to submit and presses Enter again within 300 ms of the result appearing
- **THEN** the second press is ignored and the result stays on screen

#### Scenario: Held Enter
- **WHEN** the user holds Enter down so that it auto-repeats
- **THEN** only the first press has an effect

#### Scenario: Deliberate press after the guard
- **WHEN** more than 300 ms has passed since the result appeared and the user presses Enter on Next
- **THEN** the next card is shown

### Requirement: Keyboard dispute screen
On the dispute screen, the reply box SHALL have focus when the screen opens and after each reply is sent. ⌘+Enter (macOS) or Ctrl+Enter (other platforms) SHALL confirm the proposed outcome when Confirm is enabled. Esc SHALL close the dispute screen. "Save anyway" SHALL have no keyboard shortcut.

#### Scenario: Start typing straight away
- **WHEN** the user presses Dispute
- **THEN** the dispute screen opens with focus in the reply box

#### Scenario: Confirm from the keyboard
- **WHEN** a proposal is shown, Confirm is enabled, and the user presses ⌘/Ctrl+Enter
- **THEN** the proposal is confirmed exactly as if Confirm were pressed

#### Scenario: Confirm disabled
- **WHEN** the regression bank failed so Confirm is disabled, and the user presses ⌘/Ctrl+Enter
- **THEN** nothing is confirmed or saved

#### Scenario: Close with Esc
- **WHEN** the user presses Esc on the dispute screen
- **THEN** the dispute screen closes exactly as if its Close or Done button were pressed

### Requirement: IME composition is ignored
Key presses that are part of an active input-method composition SHALL NOT trigger any shortcut, submission, or focus change.

#### Scenario: Confirming a composed character
- **WHEN** the user presses Enter to confirm a character in an IME composition in any text field
- **THEN** the composition is committed and nothing is submitted or moved

### Requirement: Visible key hints and focus
Buttons with a keyboard shortcut SHALL show their key (for example "↵ Next", "1 Again", "Esc"), and the focused button SHALL show a clearly visible focus indicator in both light and dark themes.

#### Scenario: Hints on result actions
- **WHEN** a result row is shown
- **THEN** each button with a key shows that key, and the focused button is visibly distinguished from the others

### Requirement: Number keys choose a multiple-choice option
While a multiple-choice card is being answered, pressing a number from 1 up to the number of options SHALL choose the option shown at that position, replacing any earlier choice. Numbers beyond the option count SHALL do nothing. Once the result is shown, number keys SHALL return to their rating meaning.

#### Scenario: Pick with a number then submit
- **WHEN** a multiple-choice card is on screen and the user presses 2 then Enter
- **THEN** the second displayed option is submitted and its review-log entry has an answer duration

#### Scenario: Number beyond the options
- **WHEN** a multiple-choice card has 3 options and the user presses 5
- **THEN** no option is chosen

#### Scenario: Visible option keys
- **WHEN** a multiple-choice card is shown
- **THEN** each option shows its number key

### Requirement: Section shortcuts
⌘+1…⌘+N on macOS, and Ctrl+1…Ctrl+N on other platforms, SHALL open the N sidebar sections in sidebar order, exactly as clicking that sidebar button would, including in the middle of a study session or exam (no confirmation). A number with no section, a held (auto-repeated) key and a key that is part of an IME composition SHALL do nothing. The shortcuts SHALL work only once setup is complete.

#### Scenario: Open Study from the Library
- **WHEN** the Library is shown, no text field has focus, and the user presses Ctrl+3 (⌘3 on macOS)
- **THEN** the Study screen opens and its Start session button has focus

#### Scenario: Shortcut numbers follow the sidebar
- **WHEN** the marker is Jev, so the sidebar has no Calibration item, and the user presses Ctrl+5 (⌘5 on macOS)
- **THEN** Settings opens

#### Scenario: Mid study session
- **WHEN** a study session or exam is in progress and the user presses a section shortcut
- **THEN** the app does exactly what clicking that sidebar button does, without asking for confirmation

#### Scenario: No section at that number
- **WHEN** the sidebar has six items and the user presses Ctrl+9 (⌘9 on macOS)
- **THEN** nothing happens

### Requirement: Global shortcuts are ignored while typing
Section shortcuts and `?` SHALL do nothing while a text field has focus: a text input, a textarea, a select, an editable text area or a combobox. The key SHALL reach the field as usual, so `?` is typed.

#### Scenario: Typing in the Question field
- **WHEN** the Write cards Question field has focus and the user types `?` or presses Ctrl+3 (⌘3 on macOS)
- **THEN** `?` is typed into the field (the section shortcut does nothing), no screen changes and no help opens

### Requirement: Shortcuts help
Pressing `?` while no text field has focus and no dialog is open SHALL open a Keyboard shortcuts dialog listing the app's keyboard shortcuts grouped by where they apply: first the shortcuts that work everywhere (including one entry per sidebar section with its key), then each screen's shortcuts.

#### Scenario: Open the help
- **WHEN** the user presses `?` outside a text field
- **THEN** the Keyboard shortcuts dialog opens with focus inside it, listing the section shortcuts and each screen's shortcuts

#### Scenario: Close the help
- **WHEN** the Keyboard shortcuts dialog is open and the user presses Esc
- **THEN** the dialog closes and focus returns to the element that had focus before it opened

### Requirement: Dialogs keep keyboard focus
A modal dialog SHALL be announced as a labelled modal dialog, move focus to its first control when it opens, keep Tab and Shift+Tab within its controls (wrapping at either end), close on Esc, and return focus to the element focused before it opened. While a dialog is open, section shortcuts and every screen's keyboard shortcuts SHALL be suspended.

#### Scenario: Tab stays inside
- **WHEN** a dialog is open and focus is on its last control and the user presses Tab
- **THEN** focus moves to the dialog's first control; Shift+Tab from the first control moves to the last

#### Scenario: Esc only closes the dialog
- **WHEN** the shortcuts help is open over the Write cards screen after a card was written, and the user presses Esc
- **THEN** the dialog closes and the writing session does not end

#### Scenario: No section change behind a dialog
- **WHEN** a dialog is open and the user presses a section shortcut
- **THEN** the screen behind the dialog does not change

### Requirement: Focus moves to the new screen
After any change of section or screen, keyboard focus SHALL move to the new screen's main heading, or to the main area while the screen is still loading and then to its heading once it appears, unless focus has moved on by then. When the new screen moves focus to its own default control (Start session on Study, the Question field on Write cards, the reply box on the dispute screen), that control SHALL keep focus. Opening the app SHALL not move focus.

#### Scenario: Section change from the sidebar
- **WHEN** the user focuses the Settings sidebar button and presses Enter
- **THEN** the Settings screen is shown and its heading has focus

#### Scenario: Screen with a default control
- **WHEN** the user opens Write cards from the sidebar with the keyboard
- **THEN** the Question field has focus, not the heading

#### Scenario: Screen that loads first
- **WHEN** the user opens a card's page from the Library and the page shows its heading after loading
- **THEN** the card's heading has focus once it is shown

### Requirement: Current section is marked
The sidebar button of the section being shown SHALL be marked as the current page for assistive technology, and every sidebar button SHALL name its section shortcut in its tooltip.

#### Scenario: After switching section
- **WHEN** the user switches to Study
- **THEN** the Study sidebar button is marked as the current page, no other sidebar button is, and its tooltip reads "Study (Ctrl+3)" (or "Study (⌘3)" on macOS)

### Requirement: Landing focus counts as nothing in particular
The heading or main area that receives focus after a screen change SHALL count as nothing in particular having focus, so keys that act while nothing in particular has focus act there too. Once focus leaves it, it SHALL no longer take focus from a mouse click, so clicking plain text in the screen leaves nothing focused. A section change while it has focus SHALL move focus to the new screen as usual.

#### Scenario: Enter right after navigating
- **WHEN** the user switches to a screen whose Enter acts while nothing in particular has focus, and its heading has focus
- **THEN** pressing Enter acts as if nothing in particular had focus

#### Scenario: Click on plain text after a loading screen
- **WHEN** the user opened a card's page (focus landed on the main area while it loaded), then went to Study, started a session on a multiple-choice card, and clicked the question text
- **THEN** nothing in particular has focus and pressing 2 chooses the second option

#### Scenario: Section change from a landed main area
- **WHEN** the main area has focus after a screen change and the user switches to a screen with a heading
- **THEN** the new screen's heading has focus

### Requirement: Shortcuts button in the sidebar
The sidebar SHALL end with a Shortcuts button showing the `?` key, reachable with Tab, which opens the Keyboard shortcuts dialog. It SHALL not be one of the numbered sections. Closing the dialog SHALL return focus to it.

#### Scenario: Open the help from the sidebar
- **WHEN** the user activates the sidebar Shortcuts button with Enter
- **THEN** the Keyboard shortcuts dialog opens, and Esc closes it with focus back on the button

### Requirement: Library deck tree is one Tab stop
The Library's deck navigation panel SHALL present "All decks" and the listed decks as a tree with a single Tab stop:
the current deck's entry, or the entry the arrow keys last moved to since the current deck changed, while it is still
listed. Each entry SHALL be announced with its
level, whether it is expanded, and whether it is the current deck. Mouse use of the toggle and name SHALL work as
before.

#### Scenario: One Tab stop
- **WHEN** focus is on a tree entry and the user presses Tab
- **THEN** focus leaves the tree for the next control after it, not another entry

#### Scenario: Tab lands on the current deck
- **WHEN** "C" is the current deck and the user Tabs into the tree from the search box
- **THEN** focus is on "C"

### Requirement: Library deck tree arrow keys
With focus on a deck tree entry, Arrow Down and Arrow Up SHALL move focus to the next and previous listed entry, and
Home and End to the first and last. Arrow Right SHALL expand a collapsed deck that has subdecks, or move to its first
subdeck when it is expanded; Arrow Left SHALL collapse an expanded deck, or move to its parent deck. Enter or Space
SHALL make the focused entry the current deck, shown in the content pane, with focus staying on the entry.

#### Scenario: Move, expand and open
- **GIVEN** decks "A" (containing "B") and "C", all collapsed, with "All decks" current
- **WHEN** the user Tabs into the tree (focus on "All decks") and presses Arrow Down, Arrow Right and Enter
- **THEN** focus is on "A", "A" is expanded with "B" listed beneath it, and "A" is the current deck shown in the content pane

#### Scenario: Left goes to the parent, then collapses it
- **GIVEN** "A" is expanded and focus is on "B"
- **WHEN** the user presses Arrow Left twice
- **THEN** focus is on "A" after the first press and "A" is collapsed after the second

### Requirement: Library inline panels keep keyboard focus
The Library's inline panels (New deck, Rename, New subdeck, Move to… and Delete in the deck header, the Import panel,
and the bulk "Move to…", "Add tag" and "Remove tag" panels, one bulk panel at a time) SHALL move focus to their first
field, else first control, when opened; close on Esc pressed inside them, or with nothing in particular focused, as
Cancel would; and return focus to their button. When that button is gone (the current deck changed),
focus SHALL go to the content pane's heading.

#### Scenario: Rename from the keyboard
- **WHEN** a deck is current and the user focuses Rename and presses Enter
- **THEN** focus is in the name field; pressing Esc closes the form and focus is back on Rename

#### Scenario: Import panel
- **WHEN** the user activates Import with Enter
- **THEN** focus is on the file field; Esc closes the panel and focus is back on the Import button

#### Scenario: New deck created
- **WHEN** the user creates a deck from New deck with Enter
- **THEN** the new deck is current and focus is on the content pane's heading

#### Scenario: Add tag panel
- **WHEN** cards are selected and the user activates "Add tag" with Enter
- **THEN** focus is in the tag field; Esc closes the panel and focus is back on "Add tag"

#### Scenario: One bulk panel at a time
- **WHEN** the "Add tag" panel is open and the user opens the bulk "Move to…" picker
- **THEN** the tag panel closes and focus is in the picker; Esc closes the picker with focus back on "Move to…"

### Requirement: Library delete confirmation from the keyboard
Every control of the deck Delete confirmation, including Cancel and the Delete button, SHALL be reachable with Tab,
and Esc SHALL cancel it.

#### Scenario: Delete confirmation
- **WHEN** the Delete confirmation is open for an empty deck
- **THEN** Tab reaches Cancel and Delete, and Esc closes the confirmation with focus back on Delete

### Requirement: Library flash is announced and dismissable from the keyboard
The Library's flash message SHALL be announced as a status, and its Dismiss button SHALL be reachable with Tab;
dismissing it SHALL move focus to the content pane's heading.

#### Scenario: Dismiss the flash
- **WHEN** a flash is shown after a move and the user Tabs to Dismiss and presses Enter
- **THEN** the flash is gone and focus is on the pane heading

### Requirement: Library keys in the shortcuts help
The shortcuts help SHALL list the Library's keys under "Library": the deck tree's arrow keys, Home/End and Enter, Enter
on a card's question, and Esc to cancel an open deck form or panel.

#### Scenario: Help lists the Library keys
- **WHEN** the user opens the shortcuts help
- **THEN** a "Library" group lists the deck tree keys, opening a card with Enter and Esc to cancel a form

### Requirement: Library breadcrumb and subdeck links from the keyboard
The content pane's breadcrumb ancestors and the Subdecks list's deck names SHALL be reachable with Tab and open their
deck with Enter. When opening a deck removes the focused control from the page, focus SHALL move to the content pane's
heading.

#### Scenario: Breadcrumb from the keyboard
- **WHEN** "A / B" is the current deck and the user Tabs to the "A" breadcrumb link and presses Enter
- **THEN** "A" is the current deck and focus is on the pane heading

### Requirement: Card page tabs are a tab list
The tabs on a card's page SHALL be a labelled tab list whose tabs mark the selected one, with the content shown as a tab panel labelled by it. Only the selected tab SHALL be in the Tab order. With focus on a tab, ← and → SHALL select the previous and next tab (wrapping at the ends), and Home and End the first and last, moving focus with the selection and showing its panel.

#### Scenario: Arrow and End keys
- **WHEN** focus is on the Checks tab of a free-recall card and the user presses → then End
- **THEN** Run checks is selected with focus and its panel shown, then Appeals is selected with focus and its panel shown

#### Scenario: One Tab stop
- **WHEN** the user Tabs through the card page
- **THEN** focus enters the tab list once, on the selected tab, and the next Tab leaves the tab list

### Requirement: Card page action panels keep focus
Move, Duplicate and Delete on a card's page SHALL stay enabled while their panel is open and SHALL report whether it is open; pressing the open panel's button again SHALL close it. Opening a panel SHALL move focus into it (the deck search of Move, the deck button of Duplicate, Cancel of Delete). Esc with focus in the panel SHALL close it, and closing a panel by Esc, Cancel or a move SHALL return focus to the button that opened it, never to the page body.

#### Scenario: Move with the keyboard
- **WHEN** the user focuses Move and presses Enter
- **THEN** focus is in the move panel's deck search, Move is still enabled and marked expanded, and pressing Esc closes the panel with focus on Move

#### Scenario: Delete confirmation in order
- **WHEN** the user activates Delete with Enter
- **THEN** focus is on the confirmation's Cancel button, Tab reaches Delete card next, and Esc closes the confirmation with focus on Delete

### Requirement: Card page deck lists keep focus
Esc in the Move panel's open deck list SHALL close the Move panel. Choosing a deck or pressing Esc in the Duplicate panel's deck list SHALL put focus on its deck button, so the panel's Duplicate and Cancel buttons follow in Tab order.

#### Scenario: Duplicate deck list
- **WHEN** the duplicate panel is open and the user opens its deck list and chooses a deck with Enter
- **THEN** focus is on the deck button, and Tab reaches the panel's Duplicate button

### Requirement: Card page focus after an appeal
Coming back from an appeal opened from a card's Appeals tab SHALL show the Appeals tab with focus on that appeal's Transcript or Continue button; coming back from an appeal opened with Dispute on the Mark history tab SHALL show Mark history with focus on that mark's Dispute button. Focus SHALL only be moved if nothing in particular has focus by the time the row is shown.

#### Scenario: Back from an appeal
- **WHEN** the user opens an appeal from the Appeals tab and closes it
- **THEN** the card page shows the Appeals tab with focus on that appeal's button

### Requirement: Card page edit forms use the writing keys
On a card's Edit card tab, Enter in Question SHALL move focus to Answer and Enter in Answer SHALL save, following the Write cards rules: Shift+Enter inserts a newline, Enter does nothing in an empty field, Enter in Answer with an empty Question moves focus to Question, and an unchanged card is not saved. Esc in the form SHALL neither discard the edits nor leave the page.

#### Scenario: Enter through the edit form
- **WHEN** the user changes the answer on Edit card, presses Enter in Question, then Enter in Answer
- **THEN** focus moves to Answer, then the card is saved exactly as with Save and regenerate

#### Scenario: Shift+Enter in the edit form
- **WHEN** the user presses Shift+Enter in Question or Answer on Edit card
- **THEN** a newline is inserted and nothing is saved

### Requirement: Card page options form uses the writing keys
On a multiple-choice card's Edit card tab, Enter in a non-empty Question SHALL move focus to the first option, and Enter in the option rows SHALL follow the Write cards rules, saving the card when the draft is valid and changed.

#### Scenario: Enter from the question
- **WHEN** the user presses Enter in the Question of a multiple-choice card's Edit card tab
- **THEN** focus moves to the Answer option row and no newline is inserted

### Requirement: Exam review keys
In the review mode of a finished exam, ← SHALL show the previous question and → the next one, unless a text field or the question list has focus; at the first or last question the key SHALL do nothing. Esc SHALL go back to the results. After every move (these keys, Previous, Next or the question navigator) focus SHALL be on the shown question's heading, which counts as nothing in particular having focus.

#### Scenario: Arrows step through the review
- **GIVEN** the exam review on question 2 of 3 with nothing typed into
- **WHEN** the user presses →
- **THEN** question 3 is shown with focus on its heading, and pressing ← shows question 2 again with focus on its heading

#### Scenario: Esc leaves the review
- **GIVEN** the exam review on any question
- **WHEN** the user presses Esc
- **THEN** the results screen is shown

#### Scenario: Question list keeps its keys
- **GIVEN** the question navigator's list is open in the review
- **WHEN** the user presses ← or →
- **THEN** the question shown does not change

#### Scenario: Next button moves focus to the question
- **WHEN** the user presses Next in the review
- **THEN** the next question is shown with focus on its heading

### Requirement: Exam dispute returns focus
Closing the dispute screen opened from the exam review (with Esc, Close or Done) SHALL show the same review question with focus on its Dispute button, or on the question's heading when it no longer offers Dispute.

#### Scenario: Esc from a dispute
- **GIVEN** a disputable answer in the exam review
- **WHEN** the user Tabs to Dispute, presses Enter and then closes the dispute with Esc
- **THEN** the same review question is shown with focus on Dispute

### Requirement: Exam submit confirmation focus
When the review step's submit confirmation is shown, focus SHALL move inside it, onto its Cancel button, so a second Enter does not submit. Esc SHALL cancel it, both with focus inside it and with focus on Submit exam, and focus SHALL go back to Submit exam, which stays enabled while the confirmation is shown.

#### Scenario: Confirmation takes focus
- **GIVEN** the review step with an unanswered question
- **WHEN** the user presses Submit exam
- **THEN** the confirmation is shown with focus inside it

#### Scenario: Esc cancels the confirmation
- **GIVEN** the submit confirmation is shown
- **WHEN** the user presses Esc
- **THEN** the confirmation closes, the exam is not submitted, and focus is on Submit exam

#### Scenario: Esc from Submit exam
- **GIVEN** the submit confirmation is shown and the user has moved focus back to Submit exam
- **WHEN** the user presses Esc
- **THEN** the confirmation closes, the exam is not submitted, and focus stays on Submit exam

#### Scenario: Time runs out with the confirmation open
- **GIVEN** a timed exam on the review step with the submit confirmation shown
- **WHEN** the time runs out
- **THEN** the exam is submitted exactly once

### Requirement: Exam marking and results by keyboard
On the marking screen, each Retry, Retry all failed and See results SHALL be reachable with Tab and work with Enter. When a retry ends with nothing left marking and focus was lost, focus SHALL move to See results. On the results screen, Review questions and Back SHALL come in that order in the Tab order, followed by Try again when it is shown; on the setup screen each past exam's Open or Resume button SHALL be reachable with Tab.

#### Scenario: Retry from the keyboard
- **GIVEN** the marking screen with failed answers and nothing marking
- **WHEN** the user Tabs to Retry and presses Enter, then Tabs to Retry all failed and presses Enter
- **THEN** the first marks that answer again and the second marks every failed answer again

#### Scenario: Results Tab order
- **GIVEN** the results screen of an exam with questions
- **WHEN** the user presses Shift+Tab from Back
- **THEN** focus is on Review questions

### Requirement: Exam setup default focus
The exam setup screen SHALL open with focus on Start exam, its default control (as Start session is on Study), so after opening Exam from the sidebar with Enter, a second Enter is a press on that focused, labelled button rather than a key acting on nothing in particular. The results screen SHALL open with focus on Back.

#### Scenario: Setup opens on Start exam
- **WHEN** the user opens Exam from the sidebar with the keyboard
- **THEN** focus is on Start exam, not on the heading

#### Scenario: Results open on Back
- **WHEN** the results screen of a finished exam is shown
- **THEN** focus is on Back

### Requirement: Study deck picker keys
The deck picker used on the Study lobby (and everywhere else the shared picker is used) SHALL follow the listbox pattern. On its closed button, ↓ or ↑ SHALL open the list, as Enter and Space do. In the open list, ↑ and ↓ SHALL move the highlight, and while the search box is empty or after the user has moved the highlight with a key, Home and End SHALL highlight the first and last row and, in multi-select mode, Space SHALL toggle the highlighted deck (otherwise those keys edit the search text).

#### Scenario: Toggle with Space and close with Esc
- **WHEN** the Study lobby's deck picker is open in multi-select mode with nothing typed, and the user presses ↓, Space and Esc
- **THEN** the highlighted deck is toggled, the list closes, focus is on the picker's button, and no session starts

#### Scenario: Open from the button
- **WHEN** the picker's button has focus and the user presses ↓
- **THEN** the list opens with focus in its search box

#### Scenario: Space while searching
- **WHEN** the user has typed "cell" in the search box without moving the highlight and presses Space
- **THEN** a space is typed into the search text and no deck is toggled

### Requirement: Study deck picker returns focus to its button
In the deck picker's open list, Enter SHALL choose the highlighted row as before (single-select: choose and close; multi-select: toggle and keep the list open) and Esc SHALL close the list; neither SHALL reach the screen's own shortcuts. When the list closes by Esc, by choosing in single-select mode, or after creating a deck, focus SHALL be on the picker's button.

#### Scenario: Esc returns to the button
- **WHEN** the Study lobby's deck picker is open and the user presses Esc
- **THEN** the list closes, focus is on the picker's button and no session starts

#### Scenario: Choose with Enter in single-select mode
- **WHEN** a single-select deck picker is open and the user presses ↓ then Enter
- **THEN** the highlighted deck is chosen, the list closes and focus is on the picker's button

### Requirement: Study deck picker never traps Tab
While the deck picker's list is open, Tab SHALL move from its search box through the list's enabled footer buttons (multi-select: Clear, Select shown) and, from the last, close the list and focus the next visible control after the picker, wrapping to a dialog's first control at a dialog's end. Shift+Tab SHALL move back and, from the search box, close the list onto the picker's button. Focus leaving the picker any other way SHALL close the list.

#### Scenario: Tab moves on
- **WHEN** a single-select deck picker, or a multi-select one with nothing chosen and no deck shown, is open and the user presses Tab
- **THEN** the list closes and focus is on the next control after the picker

#### Scenario: Tab through the footer
- **WHEN** the Study lobby's deck picker is open with a deck chosen and the user presses Tab three times
- **THEN** focus moves to Clear, then Select shown, then the list closes and focus is on Start session

#### Scenario: Clear from the keyboard
- **WHEN** the user Tabs to Clear and presses Enter
- **THEN** every chosen deck is removed and focus is back in the search box

#### Scenario: Shift+Tab goes back to the button
- **WHEN** the deck picker is open with focus in its search box and the user presses Shift+Tab
- **THEN** the list closes and focus is on the picker's button

#### Scenario: Hidden and dialog controls
- **WHEN** the picker is the last visible control in a dialog, followed only by a hidden control, and the user Tabs out of it
- **THEN** the list closes and focus is on the dialog's first control, never on the page

### Requirement: Study forecast month buttons keep focus
Pressing the forecast's Previous month or Next month button from the keyboard SHALL not lose focus: the buttons SHALL stay usable while the next month loads, and when Previous month becomes disabled because the current month is shown again, focus SHALL move to Next month. When "Next due" shows a day with no Study ahead button, focus SHALL go to that day.

#### Scenario: Back to the current month
- **WHEN** the forecast shows next month, Previous month has focus and the user presses Enter
- **THEN** the current month is shown and focus is on Next month

#### Scenario: Through months while loading
- **WHEN** Next month has focus and the user presses Enter twice before the first month has loaded
- **THEN** focus stays on Next month and the calendar shows the month two ahead

### Requirement: Study summary returns to the missed card
On the session summary, the missed cards' links SHALL be reachable with Tab in list order, before Back. After the user opens a missed card from its link and goes back to Study, the summary SHALL be shown with focus on that card's link.

#### Scenario: Open a missed card and come back
- **WHEN** the summary lists two missed cards, the user Tabs to the second card's link, presses Enter, and then goes back from the card's page
- **THEN** the summary is shown and the second card's link has focus

#### Scenario: Summary shown afresh
- **WHEN** a session ends and its summary is shown
- **THEN** Back has focus as before

### Requirement: Setup wizard step change moves focus to the step heading
In the first-run setup wizard, after Back or Next changes the step, keyboard focus SHALL move to the new step's heading. The heading SHALL count as nothing in particular having focus, and Tab from it SHALL reach the step's first control.

#### Scenario: Next with Enter
- **WHEN** the wizard is on step 1 and the user focuses Next and presses Enter
- **THEN** step 2 is shown and its heading has focus

#### Scenario: Back with Enter
- **WHEN** the wizard is on step 2 and the user focuses Back and presses Enter
- **THEN** step 1 is shown and its heading has focus

### Requirement: Setup wizard keeps Tab inside
The setup wizard SHALL keep Tab and Shift+Tab within its own content: Shift+Tab with focus on the step heading or the wizard's first control SHALL move focus to its last control, and Tab on its last control SHALL move focus to its first control.

#### Scenario: Shift+Tab from the step heading
- **WHEN** step 2's heading has focus after Next and the user presses Shift+Tab
- **THEN** focus is on a control inside the wizard

#### Scenario: Tab from the last control
- **WHEN** the wizard's last control has focus and the user presses Tab
- **THEN** focus moves to the wizard's first control

### Requirement: Settings controls follow the visual Tab order
On the Settings page, Tab SHALL reach every field, checkbox, segmented bar and button exactly once, in the order they appear on screen, from the theme bar to the last backup's Restore…. Each segmented bar SHALL be one Tab stop. Each control reached SHALL show a visible keyboard focus indicator in both light and dark themes.

#### Scenario: Tab from the first field to the last
- **WHEN** the theme bar has focus on Settings and the user presses Tab repeatedly until the last backup's Restore… has focus
- **THEN** the theme bar, the marker bar, the marker fields, the shared-settings checkbox, each agent field, the concurrency and multiple-choice fields, Test connections and the backups controls are each reached once in that order, each with a visible focus ring

### Requirement: Settings actions keep focus while working
Test connections and the wizard's Finish SHALL keep keyboard focus while their work runs and after it ends. While working they SHALL be marked unavailable and ignore further presses. Their outcome SHALL be announced without moving focus.

#### Scenario: Test connections from the keyboard
- **WHEN** the user focuses Test connections and presses Enter
- **THEN** the outcome is announced as a status and focus stays on Test connections

#### Scenario: Saved from the keyboard
- **WHEN** the user changes a Settings field and presses Enter in it
- **THEN** "Saved" is announced in its section's status and focus stays in the field

### Requirement: Calibration focus follows its phases
Every Calibration control SHALL be reachable with Tab. Run calibration and Accept thresholds SHALL keep focus while working, with a status announcing that calibration is running and then its outcome. A result appearing while focus is on Run calibration or nothing in particular SHALL move focus to the Result heading. Accept thresholds or Discard SHALL move focus to the Run calibration (or Recalibrate) button. Opening the screen with nothing focused SHALL focus its heading.

#### Scenario: Run from the keyboard
- **WHEN** the user focuses Run calibration, presses Enter, and the run finishes
- **THEN** the Result heading has focus and Tab reaches Accept thresholds and Discard

#### Scenario: Discard
- **WHEN** a result is shown and the user activates Discard with Enter
- **THEN** the result is gone and focus is on the Run calibration button

#### Scenario: Accept
- **WHEN** a result is shown and the user activates Accept thresholds with Enter
- **THEN** the thresholds are saved, "Thresholds accepted." is announced and focus is on the Recalibrate button

### Requirement: Settings keys in the shortcuts help
The shortcuts help SHALL list the Settings keys under "Settings": the arrow keys that choose an option in the theme and marker bars.

#### Scenario: Help lists the Settings keys
- **WHEN** the user opens the shortcuts help
- **THEN** a "Settings" group lists the arrow keys for the theme and marker bars

### Requirement: Write cards draft review keeps focus
On Write cards' From notes, after a draft is kept or discarded focus SHALL move to the next draft's Question field, or the previous draft's when the last one went, or Generate when no drafts are left, never to the page body. Discard all SHALL put focus on Undo and Undo on the first restored draft. A draft that could not be kept SHALL keep focus on its Keep. Focus SHALL only move when it is on nothing in particular or still on the pressed button.

#### Scenario: Keep the first of three drafts
- **GIVEN** From notes shows three drafts
- **WHEN** the user focuses the first draft's Keep and presses Enter
- **THEN** the first draft is saved and leaves the list, and focus is on the second draft's Question field

#### Scenario: Discard the last draft
- **GIVEN** From notes shows one draft
- **WHEN** the user discards it with the keyboard
- **THEN** focus is on Generate

#### Scenario: Discard all and Undo
- **WHEN** the user presses Discard all with the keyboard, then Undo
- **THEN** focus is on Undo after Discard all, then on the first restored draft's Question field

### Requirement: Write cards draft controls in order
On From notes, Tab SHALL reach the deck picker, the Notes field, the Undo for Use selected while it is offered, From
file… (and Cancel while a file is read), then
while a file's sections are listed Select all, each section's checkbox in order and Use selected, then the draft
type bar (one stop), Generate, Keep all and Discard all, then for each draft in order its Question, its answer or
option fields, Keep and Discard.

#### Scenario: Tab through drafts
- **GIVEN** From notes shows two drafts
- **WHEN** the user Tabs from the Notes field
- **THEN** focus reaches each of those controls once, in that order

#### Scenario: Tab through a file's sections
- **GIVEN** From notes lists a picked file's three sections
- **WHEN** the user Tabs from From file…
- **THEN** focus reaches Select all, the three section checkboxes in order and Use selected, then the draft type bar

### Requirement: Write cards option rows keep focus
In the Write cards multiple-choice option rows, removing a row SHALL put focus in the row that takes its place, or the previous row when the last row was removed. When Generate finishes, focus SHALL go to the first row it filled, or to "Fix with assistant" or Generate when it failed, provided focus was lost or still on Generate.

#### Scenario: Remove row 2 of 4 with Enter
- **GIVEN** the option editor has four rows
- **WHEN** the user focuses row 2's Remove and presses Enter
- **THEN** focus is in the text field of the row now second

#### Scenario: Generate from the keyboard
- **WHEN** the user presses Enter on Generate and it fills the empty rows
- **THEN** focus is in the first row it filled

### Requirement: Write cards rework chat returns focus
Closing the question rework chat opened from Write cards with Esc or Close SHALL return focus to the "Fix with assistant" button that opened it. Esc with the chat open SHALL close only the chat; the writing session SHALL NOT end.

#### Scenario: Esc closes the chat
- **GIVEN** a card was written this session and the rework chat was opened with "Fix with assistant"
- **WHEN** the user presses Esc
- **THEN** the chat closes, focus is on "Fix with assistant", and the session review is not shown

### Requirement: Esc closes an inline panel from its trigger
An inline panel or form that a button opens in place (the Library's deck forms and pickers, the card page's Move,
Duplicate and Delete panels, the exam submit confirmation) SHALL also close on Esc while focus is on the button
that opened it, exactly as Esc inside the panel does, and focus SHALL stay on that button. Esc with focus on any
other control outside the panel SHALL leave the panel open.

#### Scenario: Esc on the trigger
- **GIVEN** an inline panel is open and the user has moved focus back to the button that opened it
- **WHEN** the user presses Esc
- **THEN** the panel closes and focus stays on that button

#### Scenario: Esc elsewhere
- **GIVEN** an inline panel is open and focus is on a control that is neither inside it nor its trigger
- **WHEN** the user presses Esc
- **THEN** the panel stays open

### Requirement: Exam submit button reports its confirmation
While the review step's submit confirmation can be opened, Submit exam SHALL report whether it is expanded, and while the confirmation is shown it SHALL name the confirmation as the panel it controls, so it is not mistaken for the confirmation's own Submit exam button.

#### Scenario: Confirmation open
- **GIVEN** the review step with an unanswered question
- **WHEN** the user presses Submit exam
- **THEN** Submit exam is marked expanded and controls the confirmation; after Esc it is marked collapsed

#### Scenario: Nothing to confirm
- **GIVEN** the review step with every question answered and none flagged
- **WHEN** the review step is shown
- **THEN** Submit exam carries no expanded state

### Requirement: Library deck tree entries describe their count and state
Each deck tree entry's name SHALL be its deck path ("All decks" for the root), and its accessible description SHALL
give its card count and, for an effectively inactive or archived deck, its state badge text.

#### Scenario: Entry description
- **GIVEN** "A" has 5 cards and is inactive, and "C" has 1 card
- **WHEN** a screen reader reads the tree entries
- **THEN** "A" is described as "5 cards Inactive" and "C" as "1 card"

### Requirement: Library bulk picker list closes onto its button
Esc in the bulk "Move to…" picker's open deck list SHALL close only the list, with focus on the picker's deck button,
never the page; a second Esc SHALL close the picker with focus on "Move to…".

#### Scenario: Bulk picker, Esc twice
- **GIVEN** rows are selected and the user opened the bulk "Move to…" picker with Enter (its deck list open)
- **WHEN** the user presses Esc, then Esc again
- **THEN** after the first Esc the list is closed with focus on the picker's deck button, and after the second the
  picker is closed with focus on "Move to…"

### Requirement: Card page keeps its Back destination after an appeal
The card page shown after closing an appeal opened from it SHALL keep the Back destination it had before the appeal:
"← Library" returning to the card's row when it was opened from the Library, "← Session summary" when it was opened
from a Study session summary.

#### Scenario: Library row after an appeal
- **GIVEN** the user opened a card from its Library row, opened an appeal from its Appeals tab and closed it
- **WHEN** the user activates "← Library"
- **THEN** the Library is shown with focus on that card's question in its row

#### Scenario: Session summary after an appeal
- **GIVEN** the user opened a missed card from a Study session summary, opened an appeal from its page and closed it
- **WHEN** the card page is shown again
- **THEN** its back button reads "← Session summary" and returns to the summary

### Requirement: Focus after the setup wizard
Finishing the first-run setup wizard SHALL count as a screen change: the first screen it opens (the Library, or
Calibration for Laya) SHALL get focus as after any screen change.

#### Scenario: Finish the setup wizard
- **WHEN** the user presses Enter on the wizard's Finish with Jev as the marker
- **THEN** the Library is shown with its heading focused

### Requirement: Esc on the trigger after a panel field took focus
Esc on the button that opened an inline panel SHALL close the panel, with focus staying on the button, even when a
field inside the panel took focus as it opened (the deck Delete confirmation's type-to-confirm field).

#### Scenario: Esc on Delete after the typed-name field took focus
- **GIVEN** a deck with cards and nowhere to move them, whose Delete confirmation opened with focus on its
  type-to-confirm field
- **WHEN** the user moves focus back to the header's Delete button and presses Esc
- **THEN** the confirmation closes and focus stays on Delete

### Requirement: Calibration Discard waits for Accept
While Accept thresholds is working, Discard SHALL be marked unavailable and ignore presses.

#### Scenario: Discard while accepting
- **GIVEN** the user pressed Accept thresholds and the save is still running
- **WHEN** the user activates Discard
- **THEN** Discard is marked unavailable, the result stays shown, and the thresholds are then accepted

### Requirement: Study undo shortcut
In a study session and on its summary, Ctrl+Z (⌘Z on macOS) with no Shift or Alt SHALL do what the Undo last answer control does, when no text field has focus and no dialog is open. A held (auto-repeated) key and a key that is part of an IME composition SHALL do nothing. The control SHALL show the key, and the shortcuts help SHALL list it under Study.

#### Scenario: Undo from the result
- **WHEN** a card's rating is recorded, focus is on its result actions, and the user presses Ctrl+Z (⌘Z on macOS)
- **THEN** the same question is shown unanswered with focus in its answer box

#### Scenario: Key hint and help
- **WHEN** a study session is shown, or the user opens the shortcuts help
- **THEN** the Undo last answer control shows Ctrl+Z (⌘Z on macOS), and the help's Study group lists it

#### Scenario: With Shift
- **WHEN** the user presses Ctrl+Shift+Z (⌘⇧Z on macOS)
- **THEN** no rating is undone

### Requirement: Study undo leaves text fields alone
While a text field has focus, such as the study answer box, Ctrl/⌘+Z SHALL reach the field as usual and undo typing, never a rating.

#### Scenario: Typing an answer
- **WHEN** an earlier card was rated, focus is in the answer box, and the user presses Ctrl+Z (⌘Z on macOS)
- **THEN** no rating is undone and the same question stays shown

### Requirement: Settings backups controls by keyboard
On Settings, Tab SHALL reach the keep-days field, Back up now, Restore from file…, Open backups folder and each backup's Restore… once, in that on-screen order, after Test connections. Back up now SHALL keep focus while it works and after; its outcome SHALL be announced without moving focus.

#### Scenario: Back up now from the keyboard
- **WHEN** the user focuses Back up now and presses Enter
- **THEN** the new backup is announced as a status and focus stays on Back up now

### Requirement: Restore confirmation focus
The restore confirmation dialog SHALL open with focus on Cancel, so Enter right after opening it cancels. Esc SHALL close it, and focus SHALL return to the Restore… button that opened it.

#### Scenario: Esc cancels a restore
- **GIVEN** focus is on a backup row's Restore… button
- **WHEN** the user presses Enter, then Esc
- **THEN** the dialog opens naming the backup's date with focus on Cancel, then closes with focus back on that row's Restore… button

### Requirement: Ending a study session early
The Study session tools SHALL have "End session", showing the Esc key, which SHALL end the session and show the summary of what was rated so far. A rated card on screen SHALL be counted; an unanswered card, or a result still waiting for the learner's rating, SHALL get no rating and stay due. The shortcuts help SHALL list it under Study.

#### Scenario: End after one rated card
- **GIVEN** a session of 3 cards where card 1 was answered and rated and card 2 is shown unanswered
- **WHEN** the learner presses End session
- **THEN** the summary shows 1 card, and card 2 gets no rating

### Requirement: End session waits and yields Esc
While a submit, rating, dispute, undo, bury or suspend is in flight, End session SHALL be unavailable and Esc SHALL do nothing, so a submitted answer is never lost. Esc SHALL end the session only when nothing inside handles it first (a dialog or list), and not while focus is in an answer box holding typed text.

#### Scenario: Esc with typed text
- **GIVEN** the answer box has focus and holds typed text
- **WHEN** the learner presses Esc
- **THEN** the session goes on and the text stays

#### Scenario: Esc with a dialog open
- **GIVEN** the shortcuts help is open during a session
- **WHEN** the learner presses Esc
- **THEN** only the help closes

### Requirement: Study bury and suspend by keyboard
Before a study card is answered, "Bury" and "Suspend" SHALL be Tab-reachable in the session tools row under the progress bar. Once its result shows, they SHALL be in the result's action row, reachable with ← → and activated with Enter, with Next still the default focus. After either one, focus SHALL move to the next card's answer box or option list, or to Back on the summary. No key SHALL be assigned to them.

#### Scenario: Bury with Tab and Enter
- **WHEN** a card is shown unanswered, the user Tabs to "Bury" and presses Enter
- **THEN** the next card is shown with focus in its answer box or option list

#### Scenario: Arrow keys on the result
- **WHEN** a card's result shows with focus on Next and the user presses → until "Suspend" has focus, then Enter
- **THEN** "Bury" and "Suspend" were each reached, and the card is suspended

### Requirement: Study undo control announces its state
The Undo last answer control SHALL be described by its "Undo stops at a disputed answer" reason while that shows, and a refused undo, bury or suspend SHALL be announced as an alert.

#### Scenario: Refused undo
- **WHEN** the user chooses Undo last answer and the undo is refused
- **THEN** the error is shown in an alert

#### Scenario: Stop reason
- **WHEN** undo stops at a disputed answer
- **THEN** the disabled control is described by the reason

### Requirement: Study waits for undo
While an undo, bury or suspend request is in flight, Next, Enter, Submit, the number keys and the result's other actions SHALL do nothing, so the session cannot move on from a card the request is about to change.

#### Scenario: Enter during an undo
- **WHEN** a rated card's result shows, the user chooses Undo last answer, and presses Enter on Next before the undo finishes
- **THEN** the session does not move on, and the same card is shown unanswered once the undo finishes

### Requirement: Study undo key is left alone when nothing can be undone
When nothing in the session can be undone, or an undo is already running, Ctrl/⌘+Z SHALL be left unhandled by the Study screen, so the platform's default for the key applies.

#### Scenario: Nothing to undo
- **WHEN** no rating has been recorded in the session and the user presses Ctrl+Z (⌘Z on macOS)
- **THEN** the Study screen does not claim the key

### Requirement: Image controls by keyboard
Insert image… and Preview SHALL be buttons reached by Tab, named by their text, and pressed with Enter or Space; Preview SHALL report whether it is on (pressed). After Insert image… inserts, focus SHALL be in the field the image went to unless the user moved focus away during the add (as "Image add leaves focus where the user moved it" states); after it is cancelled, focus SHALL be back on the button. Pasting an image SHALL use the system paste key (Ctrl/⌘+V) in the field.

#### Scenario: Preview toggled from the keyboard
- **WHEN** the user Tabs to Preview and presses Enter twice
- **THEN** the preview is shown and then hidden, the button reports pressed then not pressed, and focus stays on it

#### Scenario: Cancelled dialog keeps focus
- **WHEN** the user presses Enter on Insert image… and cancels the dialog
- **THEN** focus is back on Insert image… and no text changed

#### Scenario: Focus moved away during Insert image…
- **GIVEN** Insert image… pressed and an image chosen, the add still pending
- **WHEN** the user Tabs to another control before the add finishes
- **THEN** the reference is inserted and focus stays on that control

### Requirement: Image paste key in the shortcuts help
The shortcuts help SHALL list Ctrl/⌘+V for pasting an image at the caret under Write cards and under Card page.

#### Scenario: Help lists the image paste key
- **WHEN** the user opens the shortcuts help
- **THEN** the Write cards and Card page groups each list Ctrl/⌘+V for pasting an image

### Requirement: Keyboard walkthrough inserts and previews an image
The e2e keyboard-only walkthrough SHALL include a step that, on Write cards with keys alone, inserts an image with Insert image… (the dialog stubbed to pick the fixture image), checks focus is back in the field holding the reference, turns Preview on and checks the image is drawn, and the walkthrough SHALL stay green. The walkthrough SHALL have no cloze, reverse card or related card steps.

#### Scenario: Image step in the walkthrough
- **WHEN** the keyboard walkthrough runs in Light and in Dark
- **THEN** its image step inserts the fixture image into the free-text Answer, the preview shows it loaded, no mouse event reaches the window and the run passes

#### Scenario: No cloze or reverse shots
- **WHEN** the e2e run checks its screenshots
- **THEN** the expected screenshots hold no cloze, reverse or related-card screenshot and every expected one was written

### Requirement: Package import by keyboard
Every control of the package import SHALL be reached by Tab with a visible focus ring. After a package opens, focus
SHALL move to the preview's heading; during and after a re-plan it SHALL stay on the changed control; after a cancel
or a failed open, on "Choose deck package…"; after an import that finishes on the Library, on its summary, and one
that finishes elsewhere SHALL NOT move focus. Opening, re-planning, importing, cancelling and errors SHALL be
announced.

#### Scenario: Open by keyboard
- **WHEN** the user Tabs to "Choose deck package…" and presses Enter, and a package is picked
- **THEN** focus is on the preview's heading and the ready preview is announced

#### Scenario: Re-plan keeps focus
- **WHEN** the user changes a note type's question field with the arrow keys
- **THEN** the preview is re-planned and focus stays on that field

#### Scenario: Cancel returns focus
- **WHEN** the user presses Cancel while a package opens
- **THEN** focus is on "Choose deck package…" and the cancel is announced

#### Scenario: Import finishes after leaving the Library
- **WHEN** the user presses Ctrl+2 while an import commits and types in Write cards, and the import then finishes
- **THEN** focus stays in the field being typed in and the finished import is announced

### Requirement: Keyboard walkthrough imports a deck package
The e2e keyboard-only walkthrough SHALL include a step that, with keys alone, opens the import panel, chooses the
e2e deck package (the dialog stubbed), checks its counts, mapping and samples with maths and an image drawn, changes
the question field and sees the samples follow, and imports it with history, and SHALL stay green with no UI text
naming another app.

#### Scenario: Package step in the walkthrough
- **WHEN** the keyboard walkthrough runs in Light and in Dark
- **THEN** its package step imports two cards with three history entries, no mouse event reaches the window, no
  shown text names another app and the run passes

### Requirement: Enter in the Write cards Tags field
Enter in Tags SHALL submit the card when it can be submitted; otherwise it SHALL keep focus in Tags when the tags are invalid, else move focus to the card's first field. Esc SHALL end the session from Tags as from the other fields.

#### Scenario: Enter in Tags submits
- **GIVEN** a complete free-text card
- **WHEN** the user presses Enter in Tags
- **THEN** the card is saved and focus is back in Question

#### Scenario: Enter in Tags with an incomplete card
- **GIVEN** an empty Question and valid tags
- **WHEN** the user presses Enter in Tags
- **THEN** nothing is saved and focus moves to Question

### Requirement: Write cards Tab stops
On Write cards, Tab SHALL reach every control of the form once, in visual order: the source bar, the deck picker, the card type bar, Question, the answer or option controls, Insert image…, Preview, Tags, Submit and End session. Each segmented bar SHALL be one stop.

#### Scenario: Tab through a free-text card
- **WHEN** the user Tabs through the Write form for a free-text card
- **THEN** each control is reached once, in visual order, and the Answer is followed by Insert image…

#### Scenario: Tab through a multiple-choice card
- **WHEN** the user Tabs through the Write form for a multiple-choice card
- **THEN** focus reaches Question, each option row's field and its Remove, Add option, Generate, Insert image…, Preview, Tags and Submit once, in that order

### Requirement: Image add leaves focus where the user moved it
When an image add (paste, drop or Insert image…) finishes, focus SHALL move into the field, caret after the
reference, only if the user has not moved focus away: focus is in that field or on Insert image…, or it is on the
page body and, during the add, was nowhere but that field, Insert image… or the body. Otherwise focus SHALL stay
where it is, with the reference still inserted and the caret placed after it in the field.

#### Scenario: Focus not pulled back after Tab
- **GIVEN** an image pasted into Question is still being added
- **WHEN** the user Tabs to another control and the add then finishes
- **THEN** the reference is in Question and focus is still on the control the user Tabbed to

#### Scenario: Focus not pulled back after Shift+Tab out of the editor
- **GIVEN** an image pasted into Answer is still being added
- **WHEN** the user presses Shift+Tab to the control before it and the add then finishes
- **THEN** focus is still on that control

#### Scenario: Focus into the field when it was not moved
- **GIVEN** Insert image… pressed and an image chosen
- **WHEN** the add finishes with focus still on Insert image…
- **THEN** focus is in the field holding the reference, caret after it

#### Scenario: Focus on the body without having moved
- **GIVEN** an image pasted into Answer, focus then dropping to the page body with no other control focused
- **WHEN** the add finishes
- **THEN** focus is in Answer, caret after the reference

#### Scenario: Control moved to is removed during the add
- **GIVEN** an image pasted into Question is still being added
- **WHEN** the user moves focus to another control, that control is removed (focus falls to the body) and the add then finishes
- **THEN** focus is not moved into Question

### Requirement: Save held while an image is being added
While an image is being added, the editor's save control (Submit on Write cards, Save and regenerate or Save on the
card page) SHALL be disabled with `aria-disabled`, staying focusable, and SHALL save nothing until the add settles;
Enter that would submit from a field SHALL do nothing meanwhile.

#### Scenario: Submit held until the add settles
- **GIVEN** an image add in progress on Write cards with a complete card
- **WHEN** the user reaches Submit and presses Enter
- **THEN** Submit reports `aria-disabled="true"`, focus stays on it and nothing is saved; once the add settles Submit is enabled and saves the card with the reference

### Requirement: Image add status stays truthful
Another paste, drop or Insert image… during an add SHALL be ignored and announced in the polite image status line as
"Still adding an image, so this one was ignored.", once per ignored attempt. If the target field is gone when the
add finishes, nothing SHALL be inserted and the "Adding image…" status SHALL be cleared.

#### Scenario: Second paste announced as ignored
- **GIVEN** an image add in progress
- **WHEN** the user pastes another image
- **THEN** it is not added and the polite status line reads "Still adding an image, so this one was ignored."

#### Scenario: Target field gone
- **GIVEN** an image being added to the free-text Answer
- **WHEN** the user switches the card type to multiple choice and the add finishes
- **THEN** nothing is inserted and the status line no longer reads "Adding image…"

### Requirement: Write cards From file keeps focus
On From notes, every From file control SHALL work by keyboard. After a file is read focus SHALL move to the first
section's checkbox; after a refusal, a cancelled dialog or Cancel it SHALL be on From file…; after Use selected, and
after the Undo that reverses it, it SHALL be in the Notes box. Focus SHALL only move when it is on nothing in
particular or still on the control that started the action.

#### Scenario: Pick and use sections by keyboard
- **GIVEN** the user presses Enter on From file… and chooses a file with three sections
- **WHEN** the file has been read
- **THEN** focus is on the first section's checkbox and the sections are announced; Space ticks it, Tab reaches the others, Select all and Use selected, and Enter on Use selected puts focus in the Notes box

#### Scenario: Refused file by keyboard
- **WHEN** the file chosen from From file… is refused
- **THEN** the refusal is shown and announced and focus is on From file…

#### Scenario: Undo Use selected by keyboard
- **GIVEN** Use selected replaced typed notes and focus is in the Notes box
- **WHEN** the user presses Tab, then Enter
- **THEN** Undo is reached first, the typed notes are back and focus is in the Notes box

### Requirement: Write cards From file announces its steps
On From notes, the start of a read, its outcome (sections listed, no file chosen, refused or cancelled), Use selected
and its Undo SHALL each be announced, and so SHALL the running count of ticked characters.

#### Scenario: Sections listed
- **WHEN** a picked file with three sections has been read
- **THEN** it is announced with its number of sections and characters

### Requirement: Write cards Generate keeps focus
On From notes, when Generate finishes focus SHALL move to the first new draft's Question field, or back to Generate
when it failed, provided focus was lost (Generate is unavailable while it runs) or is still on Generate.

#### Scenario: Generate from the keyboard
- **WHEN** the user presses Enter on Generate and drafts arrive
- **THEN** focus is in the first new draft's Question field

#### Scenario: Generate fails
- **WHEN** the user presses Enter on Generate and it fails
- **THEN** the error is shown and focus is on Generate

### Requirement: Exam planner panel by keyboard
The deck pane's Exam planner panel SHALL be usable with the keyboard alone, as the Library's other inline panels are: opening it with Enter SHALL move focus to the exam date field, the date SHALL be enterable with keys and confirmed with Enter, Clear and "Use N new cards a day" SHALL be reachable with Tab and activated with Enter, and Esc SHALL close it with focus back on its button.

#### Scenario: Keyboard walkthrough planner steps
- **WHEN** the e2e keyboard walkthrough runs in Light and in Dark
- **THEN** it opens the "Exam practice" deck, sets its new-card limit to 0 in Study options so the plan is behind, opens its Exam planner with Enter, types an exam date and confirms it, applies the suggestion with Enter, checks the deck's new-card limit and the on-track message, writes the `library-deck-exam-planner` screenshot and closes the panel with Esc, all without a mouse event

### Requirement: Exam planner focus and announcements
After applying, focus SHALL move to the planner panel's status message; after Clear, to the date field; after setting a date, focus SHALL stay where it was. The plan's on-track or behind message and the outcome of Clear SHALL be announced as a polite status. No completion of the panel's requests SHALL move the user to another screen.

#### Scenario: Apply from the keyboard
- **WHEN** the deck's limit is too low for the plan and the user opens the Exam planner with Enter, types a date, presses Enter, Tabs to "Use N new cards a day" and presses Enter
- **THEN** the plan appears, the status says on track, focus is on the status message and the Library is still shown

#### Scenario: Clear from the keyboard
- **WHEN** the deck has an exam date and the user Tabs to Clear and presses Enter
- **THEN** the date field is empty and focused, and "Exam date cleared." is announced

### Requirement: Reworded questions section by keyboard
Every control of the card page's Reworded questions section SHALL be reachable with Tab, with a visible focus ring.
Unavailable Generate, Recheck and Regenerate buttons SHALL stay focusable, say they are unavailable, and point to the
reason, so a keyboard user can find out why.

#### Scenario: Unavailable Generate is reachable
- **GIVEN** a card page with two fresh reworded questions
- **WHEN** the user Tabs through the Reworded questions section
- **THEN** Generate one more is reached, reports itself unavailable and is described by the limit message

### Requirement: Reworded questions focus after actions
After Generate, focus SHALL stay on Generate. After Delete or Regenerate,
focus SHALL go to Generate, or to the new reworded question's Delete after Regenerate. After a Recheck that makes it
fresh, focus SHALL go to that reworded question's Delete. Focus SHALL only be moved when it is still in the section or
on nothing in particular, so a call finishing never takes focus from where the user moved it. Each outcome SHALL be
announced in a polite status line.

#### Scenario: Regenerate by keyboard
- **GIVEN** a card page with a stale reworded question
- **WHEN** the user Tabs to its Regenerate and presses Enter
- **THEN** once the new one is made, focus is on the new reworded question's Delete and "Reworded question regenerated" is announced

#### Scenario: Focus moved away meanwhile
- **GIVEN** the user pressed Generate and then Tabbed out of the section
- **WHEN** the call finishes
- **THEN** focus stays where the user moved it

### Requirement: Reworded questions presses and announcements
The same outcome twice in a row in the Reworded questions section SHALL be announced again. A second press of a
button before its first request has started SHALL make no second request.

#### Scenario: Double press
- **WHEN** the user presses Generate one more twice in quick succession
- **THEN** one request is made

#### Scenario: Same outcome twice
- **WHEN** the user deletes two reworded questions one after the other
- **THEN** "Reworded question deleted" is announced after each

### Requirement: Keyboard walkthrough covers reworded questions
The e2e keyboard walkthrough SHALL, with the keyboard only, write a free-text card with "Also make 2 reworded
questions" checked (the stub generator answers), open its card page, see two reworded questions, edit the card's
answer, see them stale and regenerate one. Screenshots of the section with two reworded questions and with stale ones
SHALL be taken in light and dark.

#### Scenario: Walkthrough variants steps
- **WHEN** the e2e keyboard walkthrough runs
- **THEN** the variants steps pass in both themes and the `card-variants` and `card-variants-stale` shots exist
