# card-formatting Specification

## Purpose

Defines how a card's source text is read as formatted text (emphasis, code, lists, maths and image references) and
the plain-text and model-text views derived from it. The source text stays the stored truth.

## Requirements

### Requirement: Paragraphs and line breaks
Card source text SHALL be read as blocks. One or more blank lines SHALL separate paragraphs, and a single newline inside a paragraph SHALL be kept as a line break.

#### Scenario: Line break kept
- **WHEN** the text "line one\nline two" is parsed
- **THEN** it is one paragraph holding "line one", a line break and "line two"

#### Scenario: Blank line separates paragraphs
- **WHEN** the text "first\n\nsecond" is parsed
- **THEN** it is two paragraphs, "first" and "second"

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

### Requirement: Inline code and code blocks
Text between matching backtick runs SHALL be inline code, shown literally with no formatting inside it. A line of three or more backticks, optionally followed by a language word, SHALL open a code block that ends at the next line of the same number of backticks; its lines SHALL be shown literally. An unclosed code block opener SHALL be ordinary text.

#### Scenario: Inline code is literal
- **WHEN** the text "run `a *b* $c$` now" is parsed
- **THEN** it has the inline code "a *b* $c$" with no italic or maths inside it

#### Scenario: Code block
- **WHEN** the text "```py\nx = 1\n**y**\n```" is parsed
- **THEN** it is one code block with the language "py" and the literal text "x = 1\n**y**"

#### Scenario: Unclosed code block
- **WHEN** the text "```\nx = 1" is parsed
- **THEN** it has no code block and its text reads "```", a line break and "x = 1"

### Requirement: Lists
A line starting with "- " (after any leading spaces) SHALL be an item of a bulleted list. A numbered list SHALL start only at a line beginning "1. ", and each following line beginning with a number and ". " SHALL continue it, whatever the number. Consecutive items of one kind SHALL form one list. A list MAY follow a paragraph line directly.

#### Scenario: Bulleted list after a paragraph line
- **WHEN** the text "Steps:\n- mix\n- bake" is parsed
- **THEN** it is a paragraph "Steps:" then a bulleted list with the items "mix" and "bake"

#### Scenario: Numbered list
- **WHEN** the text "1. first\n5. second" is parsed
- **THEN** it is a numbered list starting at 1 with the items "first" and "second"

#### Scenario: A card starting with a year is not a list
- **WHEN** the text "1066. Battle of Hastings" is parsed
- **THEN** it is one paragraph with no list

#### Scenario: A year inside a paragraph is not a list
- **WHEN** the text "It ended in\n1984. Then peace" is parsed
- **THEN** it is one paragraph with no list

### Requirement: Maths
Text between `$` pairs SHALL be inline maths and text between `$$` pairs SHALL be display maths, both kept as their source. An opening `$` SHALL be followed by a non-space character, and a closing `$` SHALL follow a non-space character and SHALL NOT be followed by a digit. A `$` or `$$` that does not pair this way SHALL stay literal text.

#### Scenario: Inline maths among formatting
- **WHEN** the text "Solve $x^2 = 4$ and **show** working" is parsed
- **THEN** it reads as the text "Solve ", the inline maths "x^2 = 4", the text " and ", the bold "show" and the text " working"

#### Scenario: Prices stay text
- **WHEN** the text "It costs $5 and $10" is parsed
- **THEN** it has no maths and reads as written

#### Scenario: Display maths
- **WHEN** the text "$$\\int_0^1 x\\,dx$$" is parsed
- **THEN** it has the display maths "\\int_0^1 x\\,dx"

#### Scenario: Unclosed display maths
- **WHEN** the text "$$x + 1" is parsed
- **THEN** it has no maths and reads "$$x + 1"

#### Scenario: Unpaired double dollar before inline maths
- **WHEN** the text "$$x$" is parsed
- **THEN** it reads as the text "$" followed by the inline maths "x"

### Requirement: Backslash escapes
A backslash before an ASCII punctuation character SHALL make that character literal and SHALL itself not be shown. A backslash before any other character SHALL stay literal. Inside inline code, code blocks and maths a backslash SHALL be kept as written.

#### Scenario: Escaped markers
- **WHEN** the text "\\$5, \\*not italic\\* and \\\\" is parsed
- **THEN** it is the text "$5, *not italic* and \\"

#### Scenario: Escaped dollar inside maths
- **WHEN** the text "$a \\$ b$" is parsed
- **THEN** it has the inline maths "a \\$ b"

### Requirement: Raw HTML stays literal
Card source text SHALL never be read as HTML. Angle brackets and anything between them SHALL stay literal text.

#### Scenario: Tags shown as written
- **WHEN** the text "<b>hi</b>" is parsed
- **THEN** it is the text "<b>hi</b>" with no bold part

### Requirement: Image references
An image SHALL be referenced as `![alt](media:<hash>)`, where the hash is the image's SHA-256 written as 64 lowercase hexadecimal characters and the alt text is one line without unescaped brackets. Anything that does not match this form, including a hash of another length or with other characters, SHALL stay literal text.

#### Scenario: Image reference
- **WHEN** the text "See ![heart](media:<64-hex hash>) here" is parsed
- **THEN** it reads as the text "See ", an image with the alt "heart" and that hash, and the text " here"

#### Scenario: Malformed hash
- **WHEN** a reference's hash has 63 characters, uppercase letters or a non-hex character
- **THEN** it is not an image and reads as written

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

### Requirement: Model-text view
The text given to the marker, generator, appeal and repair models SHALL be the card's source text unchanged except that each image reference is replaced by "[Image: alt]", or "[Image]" when the alt is empty. A reference inside inline code or a code block SHALL be left as written.

#### Scenario: Image described for the model
- **WHEN** the model-text view of "See ![heart](media:<64-hex hash>) here" is taken
- **THEN** it is "See [Image: heart] here"

#### Scenario: Other formatting kept as source
- **WHEN** the model-text view of "Solve $x^2$ and **show** it" is taken
- **THEN** it is "Solve $x^2$ and **show** it"

### Requirement: Referenced images
The images a card text references SHALL be listed as their hashes, each once, in the order they first appear. A malformed reference or one inside code SHALL not be listed.

#### Scenario: Hashes listed once
- **WHEN** the images of a text referencing hash A, then hash B, then hash A again are listed
- **THEN** the list is A, B

#### Scenario: Malformed reference not listed
- **WHEN** the images of a text whose only reference has a 63-character hash are listed
- **THEN** the list is empty

### Requirement: Robust parsing
Parsing card text SHALL always succeed, whatever the input, and SHALL take time proportional to the text's length. Markers that do not pair, and bold or italic nested more than 32 deep, SHALL fall back to literal text.

#### Scenario: Unterminated and nested markers
- **WHEN** a text with an unclosed "$$", thousands of unmatched "*", "_", "`" and "$" markers, or thousands of nested bold markers is parsed
- **THEN** parsing returns a result without failing, the unpaired markers read as literal text, and 200,000 characters of each such pattern parse within a few seconds in all, which time growing with the square of the length would miss by far

#### Scenario: Random input
- **WHEN** many random texts built from marker characters, letters, spaces and newlines are parsed
- **THEN** every parse returns a result without failing

### Requirement: Cloze gaps pass through
Cloze gap syntax `{{cN::text}}` and `{{cN::text::hint}}` SHALL not be changed by parsing or by the plain-text and model-text views, and formatting inside a gap's text or around a gap SHALL be read like any other text.

#### Scenario: Gap kept
- **WHEN** the plain-text and model-text views of "The {{c1::mitochondria::organelle}} makes ATP" are taken
- **THEN** both are "The {{c1::mitochondria::organelle}} makes ATP"

#### Scenario: Formatting inside a gap
- **WHEN** the gap text "**ATP**" is parsed as a fragment
- **THEN** it is the bold "ATP"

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
