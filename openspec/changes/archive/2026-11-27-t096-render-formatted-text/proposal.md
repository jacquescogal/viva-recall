# Proposal

## Why

Card source text can now be read as formatting and maths (the card-formatting parser), but every screen still shows
it as written: a learner who types `**bold**` or `$\frac{a}{b}$` sees the markers. This change draws the formatted
text wherever a card is studied or opened, and uses the plain-text view in lists and snippets, so formatting becomes
usable end to end.

## What Changes

- Add KaTeX, bundled with the app (script, stylesheet and fonts served from the app itself, no remote source; the
  Content Security Policy stays free of remote origins). THIRD_PARTY_NOTICES.md is regenerated.
- New renderer component that maps the parsed tree to page elements: paragraphs, line breaks, bold, italic, inline
  code, code blocks, bulleted and numbered lists, inline and display maths, and images. Maths drawn by KaTeX (with
  untrusted commands such as links switched off and size/expansion caps) is the only HTML ever injected; everything
  else is built as elements from text, so raw HTML in a card always shows literally.
- A maths error shows the maths source in an error style, with the error message as its tooltip.
- Display maths is labelled with its source for assistive technology.
- Images are drawn by the media store's `MediaImage` (T-097): the stored image, or its missing-image placeholder.
- Use it for the question and answer (and multiple-choice options) in Study, Exam, Exam results, Appeal and the card
  page (its heading and a new read-only answer line).
- Cloze passages: the text between gaps and inside gaps is formatted; formatting that spans a gap works too, and
  maths that crosses a gap boundary falls back to its source.
- Lists and snippets use the plain-text view: Library rows, deck search snippets, the Study summary, the import
  preview, exam lists and marking rows.
- Parser follow-ups from its review: an emoji (or any character outside the basic plane) next to a marker is read as
  one character, so `**Well done**🎉` is bold; the long-input test gets an explicit timeout; the nesting-cap marker is
  documented; the plain-text requirement says numbered items are renumbered from 1.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `card-formatting`: adds how formatted card text is shown (rendering, maths, safety, images, cloze passages, plain
  text in lists) and corrects the emphasis and plain-text requirements.

## Impact

- New dependency: `katex` (MIT), bundled into the renderer like React.
- New: `src/renderer/src/components/RichText.tsx` (+ tests). Changed: `ClozeText.tsx`, the Study, Exam, ExamResults,
  Appeal, CardDetail, Library, StudySummary, ImportPanel screens, DeckNav, ExamMarking, `main.tsx` (stylesheet),
  `styles.css` (own section), `electron.vite.config.ts` (fonts never inlined), `scripts/third-party-notices.mjs`
  (katex listed as bundled), `src/shared/richText.ts` (+ tests), the e2e fixture and run.
- No migration, no IPC change, no main-process change.

## Assumptions

- The card page had no read-only answer (only the Edit card form's text box). It gains an "Answer" line under the
  heading for free-text cards (front/back of a reverse card), drawn with the renderer; cloze cards keep their passage
  view and multiple-choice cards their Options tab.
- Multiple-choice option text is card text too, so options are drawn with the renderer (one line, no blocks) in Study,
  Exam and Exam review. The learner's own answers, appeal proposals and model replies stay plain text.
- KaTeX caps: `maxSize` 20 em, `maxExpand` 500 macro expansions, and maths source over 5,000 characters is not drawn
  (it shows as an error with its source). Rendered maths is cached per source (up to 500 entries).
- The plain-text view renumbers numbered list items from 1 in order (as it already does); the spec is corrected to
  say so rather than changing behaviour.
- KaTeX ships as a devDependency listed with React in the notices script's bundled set, since Vite bundles it into
  the renderer and nothing loads it from node_modules at runtime.
