## MODIFIED Requirements

### Requirement: Supported source files
The system SHALL read source files ending in .txt, .md, .docx, .pptx or .pdf (in any letter case) into the file's
kind and its text as an ordered list of sections, each with a label and its text, plus the total number of
characters. It SHALL refuse any other file with a readable error that lists the supported file types, without
reading it.

#### Scenario: Unsupported file type
- **GIVEN** a file named notes.odt
- **WHEN** it is read as a source
- **THEN** it is refused with an error listing .txt, .md, .docx, .pptx and .pdf, and no reader process is started

#### Scenario: Not a regular file
- **GIVEN** a path that is a folder, or that does not exist
- **WHEN** it is read as a source
- **THEN** it is refused with an error saying the file can't be opened

### Requirement: Source text length limit
The system SHALL refuse a source file whose extracted text is longer than 20,000 characters, with an error that
names the 20,000 character limit. A file at exactly the limit SHALL be read. A file holding nothing but whitespace,
however much, SHALL be refused as having no text, never as too long.

#### Scenario: Text over the limit
- **GIVEN** a .txt file of 20,001 characters on one line
- **WHEN** it is read
- **THEN** it is refused as too long, and the message names the 20,000 character limit

#### Scenario: Text at the limit
- **GIVEN** a .md file of exactly 20,000 characters
- **WHEN** it is read
- **THEN** its text is returned with a character count of 20,000

#### Scenario: No text
- **GIVEN** a .docx whose document has no text, or a .txt file of only whitespace
- **WHEN** it is read
- **THEN** it is refused with an error saying the file has no text to read

#### Scenario: Millions of whitespace characters
- **GIVEN** a .docx whose only paragraph holds 9 million spaces, and a .pptx whose slides hold only spaces
- **WHEN** each is read
- **THEN** each is refused with an error saying the file has no text to read

### Requirement: Documents (.docx)
The system SHALL read a .docx file's main document as its paragraphs in order (tabs and line breaks kept), split into
one section per heading paragraph, each holding the heading and the paragraphs up to the next heading. Text in text
boxes SHALL appear once. A heading paragraph that holds a text box SHALL stay a heading. Tabs, line breaks and
non-breaking hyphens SHALL count toward the bound on text read, like the paragraphs' own text.

#### Scenario: Document with headings
- **GIVEN** a .docx with a paragraph, a "Heading 1" paragraph "Photosynthesis" and two paragraphs under it
- **WHEN** it is read
- **THEN** there are two sections, "Before the first heading" and "Photosynthesis", the second holding the heading
  and both paragraphs on separate lines

#### Scenario: Heading holding a text box
- **GIVEN** a .docx whose "Heading 1" paragraph holds a text box with "Boxed" before its own text "Cells", followed by
  a paragraph "Small."
- **WHEN** it is read
- **THEN** "Boxed" is in the section before the first heading, and a section labelled "Cells" holds "Cells" and
  "Small."

#### Scenario: Flood of tabs
- **GIVEN** a .docx paragraph of one letter followed by far more tab elements than the bound on text read allows
- **WHEN** it is read
- **THEN** it is refused as too long, and one made of only tabs and breaks is refused as having no text

### Requirement: Bounded source reader
The system SHALL cap the source reader's JavaScript heap at 256 MB and its whole memory, including buffers outside
the heap, at 1024 MB. It SHALL refuse a read that runs out of either as too large, naming the limit hit. It SHALL
settle a read on the reader's first answer and stop the reader then. The reader SHALL NOT be able to evaluate code
from strings or use the network.

#### Scenario: Reader that runs out of memory
- **GIVEN** a reader that keeps allocating memory
- **WHEN** it reaches its memory cap
- **THEN** the read is refused as too large, with a message naming the memory limit

#### Scenario: Reader that hangs after answering
- **GIVEN** a reader that answers and then never exits
- **WHEN** its answer arrives
- **THEN** the read settles with that answer at once and the reader is killed

#### Scenario: PDF that fills the heap
- **GIVEN** a .pdf whose reading fills the reader's 256 MB heap
- **WHEN** it is read
- **THEN** it is refused as too large, with a message saying the PDF has too much text or is too complex to read

#### Scenario: No code from strings
- **GIVEN** a reader that tries to evaluate a string as code
- **WHEN** it runs
- **THEN** the evaluation is refused

### Requirement: Source files are read in place
The system SHALL read a source file where it is: it SHALL NOT copy it, write any temporary file, or store the file,
its name, its path or its text anywhere; the text exists only in memory for the caller.

#### Scenario: Nothing written
- **GIVEN** a .docx or a .pdf read as a source
- **WHEN** the read finishes
- **THEN** no file has been created in the temporary folder, and the source file is unchanged

## ADDED Requirements

### Requirement: PDF documents (.pdf)
The system SHALL read a .pdf file's own text layer, page by page in page order, one section per page with text,
labelled "Page N" by its page number, holding the page's lines of text in order. Text drawn outside a page's visible
area SHALL NOT be read, and no text SHALL be recognised from images (no OCR). There SHALL be no page limit; the
20 MB file limit and the 20,000 character text limit apply, and pages SHALL stop being read as soon as the text read
is far past the limit.

#### Scenario: Two-page PDF
- **GIVEN** a .pdf whose first page has the lines "Cells" and "The basic unit of life." and whose second page has
  "Mitochondria (organelles)"
- **WHEN** it is read
- **THEN** there are two sections, "Page 1" holding "Cells" and "The basic unit of life." on separate lines and
  "Page 2" holding "Mitochondria (organelles)"

#### Scenario: Page without text
- **GIVEN** a three-page .pdf whose second page has no text
- **WHEN** it is read
- **THEN** the sections are "Page 1" and "Page 3"

#### Scenario: PDF text at and over the limit
- **GIVEN** a .pdf of 200 pages of 100 characters each, and one with one more page
- **WHEN** each is read
- **THEN** the first gives 20,000 characters, and the second is refused as too long, naming the 20,000 character
  limit

#### Scenario: Many pages of text
- **GIVEN** a .pdf of 50,000 small pages of 100 characters each
- **WHEN** it is read
- **THEN** it is refused as too long within a few seconds, without reading every page

### Requirement: PDF refusals
The system SHALL refuse a PDF with no selectable text on any page with "This PDF has no selectable text (scanned
pages aren't supported)", a PDF that needs a password to open with an error saying it is password-protected, and a
file that isn't a valid PDF as damaged. A PDF that opens without a password SHALL be read, even if it is encrypted
to restrict copying or printing.

#### Scenario: Scanned PDF
- **GIVEN** a .pdf whose only page draws an image and has no text layer
- **WHEN** it is read
- **THEN** it is refused with "This PDF has no selectable text (scanned pages aren't supported)"

#### Scenario: Password-protected PDF
- **GIVEN** a .pdf encrypted with a user password
- **WHEN** it is read
- **THEN** it is refused with an error saying the PDF is password-protected and can't be read

#### Scenario: PDF restricted but not locked
- **GIVEN** a .pdf encrypted with an empty user password
- **WHEN** it is read
- **THEN** its text is returned

#### Scenario: Not a PDF
- **GIVEN** a file named notes.pdf holding plain text
- **WHEN** it is read
- **THEN** it is refused with an error saying the PDF is damaged

### Requirement: Hostile PDFs
The system SHALL parse PDFs only inside the source reader, with no worker, no font loading, no system fonts, no
code evaluation and nothing fetched. It SHALL NOT run JavaScript in a PDF. Every hostile PDF SHALL end, within the
reader's time limit and memory caps, in its text or a readable refusal. A PDF with more than about 8,000 pages listed directly under the root of
its page tree (rather than in a tree of page groups) MAY be refused as taking too long to read.

#### Scenario: JavaScript action
- **GIVEN** a .pdf with an open action and a document script in JavaScript, and one page of text
- **WHEN** it is read
- **THEN** its text is returned within its time limit and no script runs

#### Scenario: Broken cross-reference table
- **GIVEN** a .pdf whose cross-reference offsets and start pointer are all wrong
- **WHEN** it is read
- **THEN** its text is recovered, or it is refused as damaged, within its time limit

#### Scenario: Deeply nested objects
- **GIVEN** .pdf files nesting arrays or dictionaries a hundred thousand deep in a page, a content stream or the
  page tree
- **WHEN** each is read
- **THEN** each gives its text or is refused as damaged or as having no selectable text, within its time limit

#### Scenario: Huge page count
- **GIVEN** a .pdf of 50,000 empty 1×1 pages in a balanced page tree
- **WHEN** it is read
- **THEN** every page is read and it is refused as having no selectable text, within its time limit

#### Scenario: Huge flat page list
- **GIVEN** a .pdf of 30,000 empty pages listed directly under the root of the page tree
- **WHEN** it is read
- **THEN** it is refused as taking too long (or read) within its time limit, and the reader is no longer running

#### Scenario: Compressed stream bomb
- **GIVEN** a .pdf of about 4 MB whose one content stream inflates to 4 GB
- **WHEN** it is read
- **THEN** the reader is stopped at its 1024 MB memory cap and the read is refused as too large within its time
  limit
