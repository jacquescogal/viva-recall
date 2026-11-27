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
Text between `**` pairs SHALL be bold, and text between single `*` or `_` pairs SHALL be italic. A marker SHALL open only before the start of a word and close only after its end; a marker inside a word, or one with a space on the inner side, SHALL stay literal. Bold and italic MAY nest in each other.

#### Scenario: Bold and italic
- **WHEN** the text "a **strong** and *soft* and _also soft_ word" is parsed
- **THEN** "strong" is bold, "soft" and "also soft" are italic, and the rest is text

#### Scenario: Markers inside a word stay text
- **WHEN** the texts "2*3*4" and "snake_case_name" are parsed
- **THEN** neither has an italic or bold part and each reads as written

#### Scenario: Unmatched marker stays text
- **WHEN** the text "**not closed" is parsed
- **THEN** it is the text "**not closed"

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
The plain-text view of card text, used for list rows, snippets and search display, SHALL drop formatting markers and escapes, show maths as its source without dollars, show an image as "[image: alt]" or "[image]" without alt, keep line breaks and list markers, and separate blocks with a blank line.

#### Scenario: Plain text of formatted text
- **WHEN** the plain-text view of "Solve $x^2 = 4$ and **show** working" is taken
- **THEN** it is "Solve x^2 = 4 and show working"

#### Scenario: Plain text of an image
- **WHEN** the plain-text view of "See ![heart](media:<64-hex hash>) here" is taken
- **THEN** it is "See [image: heart] here"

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
