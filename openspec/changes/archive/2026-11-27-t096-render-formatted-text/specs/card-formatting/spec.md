## ADDED Requirements

### Requirement: Formatted card display
Wherever a card's question, answer or multiple-choice option is shown for study or reading (Study, Exam, Exam results and review, Appeal, and the card page's heading and answer), its text SHALL be drawn formatted as the card text is read: paragraphs, line breaks, bold, italic, inline code, code blocks, lists, maths and images. A heading or option SHALL hold only inline content.

#### Scenario: Bold drawn in Study
- **WHEN** a card whose question is "Name the **largest** organelle" is studied
- **THEN** the question shows "largest" in bold and no "**" characters

#### Scenario: List drawn on the card page
- **WHEN** the card page of a card whose answer is "Steps:\n- mix\n- bake" is opened
- **THEN** its answer shows "Steps:" and a bulleted list with the items "mix" and "bake"

#### Scenario: Formatted card page heading
- **WHEN** the card page of a card whose question contains "$\\frac{a}{b}$" is opened
- **THEN** its heading shows the fraction drawn as maths

### Requirement: Maths drawing
Inline and display maths SHALL be drawn as typeset maths with fonts and styles that ship with the app, and drawing them SHALL make no network request. Display maths SHALL carry its source as its accessible label. Maths that cannot be drawn SHALL show its source in an error style, with the error message as its tooltip, and the rest of the text SHALL still be shown.

#### Scenario: Fraction drawn offline
- **WHEN** a card whose question contains "$\\frac{a}{b}$" is studied
- **THEN** the fraction is drawn with the bundled maths fonts and no network request is made

#### Scenario: Display maths labelled
- **WHEN** a card text holding "$$x^2 + 1$$" is shown
- **THEN** the display maths is drawn on its own line and its accessible label is "x^2 + 1"

#### Scenario: Maths error
- **WHEN** a card text holding "$\\frac{1}{$ and more" or "$x^{$ and more" is shown
- **THEN** the unparseable maths shows its source in an error style with the error message as its tooltip, and " and more" is shown after it

### Requirement: Card text never becomes markup
Card text SHALL never create page elements from HTML written in it. The only markup injected into a page from card text SHALL be typeset maths, drawn with commands that make links, load resources or set classes, styles or attributes switched off, and with limits on sizes and macro expansion; maths source longer than a fixed limit SHALL not be drawn and SHALL show as an error.

#### Scenario: HTML shown literally
- **WHEN** a card whose text is "<img src=x onerror=alert(1)>" is shown on any screen
- **THEN** no image or other element is created from it and the text "<img src=x onerror=alert(1)>" shows as written

#### Scenario: Maths link refused
- **WHEN** a card text holding "$\\href{javascript:alert(1)}{x}$" is shown
- **THEN** no link is created and the maths shows without one

#### Scenario: Oversized maths capped
- **WHEN** a card text holding "$\\rule{99999em}{1em}$" is shown
- **THEN** the drawn rule is no larger than the size limit

### Requirement: Images in formatted text
An image reference in formatted card text SHALL be drawn in its place as the card image described by the card-media capability: the image loaded from `vr-media://m/<hash>` with the reference's alt text as its alternative text, or the "missing image" placeholder when it cannot be loaded.

#### Scenario: Image drawn in formatted text
- **WHEN** a card text holding "![heart diagram](media:<64-hex hash>)" is shown
- **THEN** an image loaded from `vr-media://m/<64-hex hash>` with the alternative text "heart diagram" is drawn in its place

### Requirement: Formatted cloze passages
A cloze passage shown with its gaps filled in SHALL be formatted like other card text, including formatting inside a gap's text and formatting that spans gaps, and the gaps of the card being studied SHALL stay highlighted. A cloze card's question SHALL be formatted with its hidden gaps shown as their placeholder. Maths that crosses a gap boundary SHALL show as its source.

#### Scenario: Maths inside a gap
- **WHEN** card 1 of the passage "{{c1::$E=mc^2$}} was proposed by {{c2::Einstein}}" is studied and its answer revealed
- **THEN** the passage shows the gap as the formula drawn as maths inside the highlight

#### Scenario: Maths in another card's gap
- **WHEN** card 2 of the passage "{{c1::$E=mc^2$}} was proposed by {{c2::Einstein}}" is studied
- **THEN** its question shows the formula drawn as maths, not hidden, and "Einstein" hidden

#### Scenario: Bold around a gap
- **WHEN** the passage "**The {{c1::nucleus}} holds DNA**" is shown filled in for card 1
- **THEN** the whole sentence is bold and "nucleus" is highlighted inside it

#### Scenario: Maths across a gap boundary
- **WHEN** the passage "$E={{c1::mc^2}}$" is shown filled in for card 1
- **THEN** it shows the source "$E=mc^2$" as text with "mc^2" highlighted, and no drawn maths

### Requirement: Plain text in lists and snippets
Library rows, deck search snippets, the Study summary's missed list, the import preview and the exam question lists SHALL show a card's text as its plain-text view, with no formatting markers and no drawn maths.

#### Scenario: Library row
- **WHEN** a card whose question is "Solve **for** $x^2 = 4$" is listed in the Library or found by the deck search
- **THEN** its row shows "Solve for x^2 = 4", with no "**" or "$" and no drawn maths

## MODIFIED Requirements

### Requirement: Bold and italic
Text between `**` pairs SHALL be bold, and text between single `*` or `_` pairs SHALL be italic. A marker SHALL open only before the start of a word and close only after its end; a marker inside a word, or one with a space on the inner side, SHALL stay literal. Bold and italic MAY nest in each other. A character outside the basic plane, such as an emoji, SHALL count as one character beside a marker.

#### Scenario: Bold and italic
- **WHEN** the text "a **strong** and *soft* and _also soft_ word" is parsed
- **THEN** "strong" is bold, "soft" and "also soft" are italic, and the rest is text

#### Scenario: Markers inside a word stay text
- **WHEN** the texts "2*3*4" and "snake_case_name" are parsed
- **THEN** neither has an italic or bold part and each reads as written

#### Scenario: Unmatched marker stays text
- **WHEN** the text "**not closed" is parsed
- **THEN** it is the text "**not closed"

#### Scenario: Emoji beside a marker
- **WHEN** the texts "**Well done**🎉" and "😀*x*" are parsed
- **THEN** "Well done" is bold followed by the text "🎉", and "x" is italic after the text "😀"

### Requirement: Plain-text view
The plain-text view of card text, used for list rows, snippets and search display, SHALL drop formatting markers and escapes, show maths as its source without dollars, show an image as "[image: alt]" or "[image]" without alt, keep line breaks, start bulleted items with "- " and numbered items with their position counted from 1, and separate blocks with a blank line.

#### Scenario: Plain text of formatted text
- **WHEN** the plain-text view of "Solve $x^2 = 4$ and **show** working" is taken
- **THEN** it is "Solve x^2 = 4 and show working"

#### Scenario: Plain text of an image
- **WHEN** the plain-text view of "See ![heart](media:<64-hex hash>) here" is taken
- **THEN** it is "See [image: heart] here"

#### Scenario: Numbered items renumbered
- **WHEN** the plain-text view of "1. first\n5. second\n- tip" is taken
- **THEN** it is "1. first\n2. second\n\n- tip"
