# Proposal

## Why

A deck package (.apkg) can be opened, planned and committed through IPC (T-104), but nothing in the app lets a user
do it. The import panel only takes delimited files. Two T-104 review minors also leave package workers running: two
overlapping opens leak one worker, and a committed package keeps its worker (and the package contents) alive until
the next open.

## What Changes

- The Library's import panel gets a "Choose deck package…" button next to the delimited file field. Main shows the
  file dialog; the renderer never sends a path or bytes.
- A package preview: counts (cards, new decks, tags, images, history entries), each note type's question and answer
  field choices, skipped items with their reasons (cloze notes and reverse cards aren't supported), sample cards
  drawn formatted (maths and images), a "Bring review history" checkbox (on by default), and the two import modes
  of the text import. Changing a mapping or the fallback deck re-plans.
- Opening and re-planning show progress with Cancel. A cancel or a time limit closes the package and the panel says
  so and offers to choose it again. Unsupported formats and packages over a limit are explained inline.
- Import runs with a busy state, then the panel closes and the Library shows a summary (cards, history entries,
  images, duplicates, suspended cards, and history entries left out by the per-import cap).
- Sample images that aren't in the media store yet are read from the open package for the preview (new channel
  `packageImport:image`), never stored before the commit; one that can't be shown gets a clear placeholder.
- `PackageImportService`: a new open supersedes (cancels and closes) one still in flight, so only one worker
  remains; a successful commit closes the session. The panel ignores the button while an open is in flight.
- Every new control is reachable by Tab with visible focus; focus is placed after open, re-plan, cancel and import;
  status changes are announced. The e2e keyboard walkthrough adds a package import done with keys alone; the e2e
  run checks the inline errors and a history-off import, with new screenshots in both themes.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `deck-package-import`: importing a deck package from the import panel (choice, preview, re-plan, history
  checkbox, commit summary, errors, cancel), preview images, and one session at a time.
- `keyboard-navigation`: the package import from the keyboard, and its step in the keyboard walkthrough.

## Impact

- `src/renderer/src/screens/ImportPanel.tsx`, new `src/renderer/src/screens/PackageImport.tsx`,
  `src/renderer/src/components/MediaImage.tsx` (an optional image source for previews), `src/renderer/src/screens/Library.tsx`
  (flash summary text), `styles.css` (own section).
- `src/main/services/packageImport.ts` (supersede, close after commit, preview image), `src/main/import/package/session.ts`
  and `packageWorker.ts` (a preview image request), `src/shared/ipc.ts`, `src/main/ipc.ts`.
- `src/main/e2e/run.ts` (the e2e package gets maths and a real image; the next pick can be a too-large or unreadable
  file), `e2e/run.mjs` (walkthrough step, UI import run, `EXPECTED_SHOTS`).

## Assumptions

- Sample images not yet in the media store are read again from the open package (checked against their hash) and
  shown as `data:` images, which the page's CSP already allows; nothing is written to the media store before the
  commit. An image the package can't give back is drawn as an "Image not shown in the preview" placeholder.
- The import mode is chosen as in the text import: "Import as manual" or "Import & generate checks".
- The summary is the Library's flash after the panel closes (as the text import does), so the imported deck is
  listed straight away; the flash takes focus, as it already does.
- Choosing a delimited file closes an open package, and choosing a package clears the delimited file; closing the
  panel (Close or Esc) cancels and closes the package.
- Committing has no Cancel: its only slow part is storing the images, which is bounded by the media budget; the busy
  state disables the panel's actions meanwhile.
- While an open is in flight the button stays focusable and reports itself disabled (`aria-disabled`) and ignores
  activation, so keyboard focus is not lost; main also supersedes an earlier open.
- The preview is not re-planned when cards change elsewhere; the commit re-checks duplicates and reports them.
- Any failed open or re-plan closes the package (time limits and worker failures close it in main already); a failed
  commit keeps the preview unless main reports the package closed.
- Choosing for one role (question or answer) the field the other role uses swaps the two, so a single change, such
  as the question to Back, gives a usable mapping rather than the same field on both sides.
- The fallback deck for notes whose deck is missing starts unset and is asked for only when the plan needs it.
- After a package import the Library's flash takes focus (it holds the summary to read); after a text import focus
  still returns to the Import button as before.
- Two quick activations and the worker after a commit are checked by service and panel tests, not by the e2e run,
  which can't count workers.
