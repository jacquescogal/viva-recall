# card-sources Specification

## Purpose

Turns a user's own file (notes, a document, slides) into plain text sections that cards can be written from, within
limits stated to the user, reading the untrusted file safely and without keeping any of it.

## Requirements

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

### Requirement: Source file size limit
The system SHALL refuse a source file larger than 20 MB before reading any of its contents, with an error that gives
the file's size and the 20 MB limit. There is no page or slide limit.

#### Scenario: File over 20 MB
- **GIVEN** a .txt file of 20 MB plus one byte, and a .docx file over 50 MB
- **WHEN** each is read as a source
- **THEN** each is refused as too large, the message names the 20 MB limit, and no reader process is started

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

### Requirement: Plain text encoding
The system SHALL decode a .txt or .md file as UTF-16 (little or big endian) when it starts with that byte-order
mark and as UTF-8 otherwise, dropping any byte-order mark and normalising line endings. It SHALL refuse a file that
is not valid text in that encoding, and a binary file, with an error saying so. A .txt file SHALL be one section.

#### Scenario: Plain text file
- **GIVEN** a .txt file with Windows line endings
- **WHEN** it is read
- **THEN** it is one section labelled "Whole file" holding its text with plain line breaks

#### Scenario: UTF-16 text
- **GIVEN** a .txt file saved as UTF-16 little endian with its byte-order mark
- **WHEN** it is read
- **THEN** its text is returned decoded, without the byte-order mark

#### Scenario: Invalid UTF-8
- **GIVEN** a .txt file containing bytes that are not valid UTF-8 and no byte-order mark
- **WHEN** it is read
- **THEN** it is refused with an error saying it isn't UTF-8 or UTF-16 text

#### Scenario: Binary file named .txt
- **GIVEN** a file named notes.txt holding binary data
- **WHEN** it is read
- **THEN** it is refused with an error saying it isn't a text file

### Requirement: Markdown sections
The system SHALL split a .md file into one section per heading (headings inside fenced code blocks don't count),
each holding its heading line and the text up to the next heading, with any text before the first heading as its own
section.

#### Scenario: Markdown split at headings
- **GIVEN** a .md file with an introduction line, a heading "# Cells" with text, a fenced code block containing
  "# not a heading", and a heading "## Mitochondria" with text
- **WHEN** it is read
- **THEN** there are three sections, labelled "Before the first heading", "Cells" and "Mitochondria", the second
  holding the code block, in file order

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

### Requirement: Presentations (.pptx)
The system SHALL read a .pptx file's slides in the presentation's slide order, one section per slide with text,
labelled "Slide N" by its position, holding the slide's text paragraphs in order. Speaker notes SHALL NOT be read and
no text SHALL be recognised from pictures.

#### Scenario: Three slides in order
- **GIVEN** a .pptx with three slides whose order in the presentation differs from their part names, and speaker
  notes on one slide
- **WHEN** it is read
- **THEN** there are three sections labelled "Slide 1", "Slide 2" and "Slide 3" holding each slide's text in the
  presentation's order, and no speaker notes text

### Requirement: Bounded reading of document archives
The system SHALL read .docx and .pptx archives only within fixed limits, checked before anything is unpacked: at most
10,000 parts, at most 200 MB declared uncompressed in total, and at most 32 MB for any part it reads. It SHALL stop
unpacking a part as soon as it yields more than it declares, and SHALL ignore parts with unsafe names. A refusal SHALL
name the limit it hit.

#### Scenario: Zip bomb
- **GIVEN** a .docx under 20 MB whose document part declares more than the uncompressed limits
- **WHEN** it is read
- **THEN** it is refused as too large, the message names the limit, and the part is not unpacked

#### Scenario: Part that lies about its size
- **GIVEN** a .docx whose document part declares a small size but unpacks to far more
- **WHEN** it is read
- **THEN** it is refused as damaged, having unpacked no more than the declared size

#### Scenario: Not an archive
- **GIVEN** a file named notes.docx that is not a zip archive
- **WHEN** it is read
- **THEN** it is refused with an error saying it isn't a valid .docx file

### Requirement: Hostile XML in documents
The system SHALL read document XML in time and memory proportional to its size: it SHALL refuse XML with a document
type declaration, SHALL expand only the predefined and numeric character references (never other entities), and
SHALL handle deeply nested elements and very long text without recursion.

#### Scenario: Entity expansion attempt
- **GIVEN** a .docx whose document part declares entities in a document type declaration
- **WHEN** it is read
- **THEN** it is refused with an error saying it uses an unsupported XML feature, and no entity is expanded

#### Scenario: Entity-filled text
- **GIVEN** a small .docx holding one text run of millions of `&amp;` references, and a small .pptx with millions of
  references outside any slide text
- **WHEN** each is read
- **THEN** the .docx is refused as too long without decoding the run, and the .pptx gives only its slide text, both
  within a few seconds

#### Scenario: Deeply nested XML
- **GIVEN** a .docx whose document part nests a hundred thousand elements
- **WHEN** it is read
- **THEN** it completes within its time limit with the text it holds or a readable refusal, never a crash

### Requirement: Killable source reader
The system SHALL read a source file's contents in a separate process with a time limit of 10 seconds plus 1 second
per MB of file, at most 60 seconds. When the time limit passes the process SHALL be killed and the read refused with
an error that gives the time limit; when the read is cancelled the process SHALL be killed and the read refused as
cancelled. A reader that exits without answering SHALL make the read fail with a readable error.

#### Scenario: Reader that hangs
- **GIVEN** a reader that never answers
- **WHEN** its time limit passes
- **THEN** it is killed and the read is refused with a timeout error naming the time limit

#### Scenario: Cancelled read
- **GIVEN** a read in progress
- **WHEN** it is cancelled
- **THEN** the reader is killed and the read is refused as cancelled

#### Scenario: Already cancelled
- **GIVEN** a cancellation that has already happened
- **WHEN** a read starts
- **THEN** it is refused as cancelled and no reader is started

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

### Requirement: Source files are chosen in the system dialog
The system SHALL let the user choose a source file only through the system's open dialog, shown by the app itself
and filtered to the supported file types; the screen asking for a file SHALL NOT be able to name a path. A cancelled
dialog SHALL read nothing. The answer SHALL hold the file's name (never its folder), its kind, its sections and its
character count.

#### Scenario: Pick a Markdown file
- **GIVEN** the user chooses notes.md in the dialog
- **WHEN** the file has been read
- **THEN** the answer holds "notes.md", its kind and its sections, and no path

#### Scenario: Dialog cancelled
- **WHEN** the user cancels the dialog
- **THEN** nothing is read and the answer is that no file was chosen

#### Scenario: A path from the screen is refused
- **WHEN** a request to choose a source file arrives carrying a path
- **THEN** it is refused as invalid and nothing is read

### Requirement: Cancelling a source file read
The system SHALL let the user cancel a source file read that is in progress, or one whose dialog is still showing;
the read SHALL then be refused as cancelled and its reader stopped. Choosing another file SHALL cancel a read still
in progress.

#### Scenario: Cancel while reading
- **GIVEN** a chosen file is being read
- **WHEN** the user cancels
- **THEN** the read is refused as cancelled

#### Scenario: Cancel while the dialog is showing
- **GIVEN** the dialog is showing
- **WHEN** a cancel arrives and the user then chooses a file
- **THEN** the file is not read and the read is refused as cancelled

### Requirement: Only a refusal's message is shown
When a source file is refused, the system SHALL pass on only the refusal's user-facing message and its kind, never
its cause or any detail from the reader. A failure that is not a refusal SHALL be shown as "This file can’t be read."

#### Scenario: Refusal with a cause
- **GIVEN** a file the reader refuses as damaged, with a technical detail
- **WHEN** the refusal reaches the screen
- **THEN** only its message is shown

#### Scenario: Unexpected failure
- **GIVEN** a read that fails with an internal error naming a path
- **WHEN** the failure reaches the screen
- **THEN** it reads "This file can’t be read." and names no path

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
