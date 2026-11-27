# Proposal: cloze cards from a gapped passage

## Why

Learners often study a passage of text by hiding one part of it at a time. Today each gap has to be written as a
separate question and answer by hand, and nothing keeps the copies in step when the passage changes. A cloze note
owns the passage and derives one card per gap number, so the cards stay consistent and editing the passage only
touches the gaps that changed.

## What Changes

- New shared parser `src/shared/cloze.ts`: numbered gaps `{{c1::text}}` with an optional hint `{{c1::text::hint}}`.
  A number may repeat. It refuses a passage with no gaps, a nested gap, an empty gap, an unclosed gap, a gap
  number outside 1 to 999, and more than 20 different numbers, each with a readable error.
- Card text for gap number n: the question is the passage with that number's gaps shown as `[…]` (or `[hint]`)
  and every other gap filled in; the answer is the hidden text, several spans of the same number joined by `; `.
  A filled passage (every gap filled in) is available for display.
- Cloze notes: fields `{ text, extra }` (extra is an optional note shown alongside the card, may be blank). The
  note-kind switch in `src/shared/cardNotes.ts` gains its cloze branch.
- `CardService.createCloze(deckId, text, extra, tags?)`: one cloze note and one queued free-text card per gap number
  (ordinal = the number), optionally tagged, in one transaction.
- `CardService.previewCloze(text, noteId?)`: the cards a passage would make and, for an existing note, which
  ordinals would be added, changed, kept unchanged and removed; saves nothing.
- `CardService.editCloze(noteId, text, extra, keepSchedule)`: a card whose own gaps are unchanged keeps its checks,
  status and schedule (its question follows the new passage), a card whose gaps changed regenerates its checks (keeping or resetting their schedule as when a card's text is edited), new numbers get
  queued cards and removed numbers' cards are deleted. `editNote` on a cloze note does the same, reads the note
  inside its transaction, and keeps its existing behaviour for reverse notes.
- Generator: cloze cards get a user message that says the question is a passage with a gap and the answer key fills
  it (key points from the hidden text, misconceptions as plausible wrong fill-ins). `GENERATOR_PROMPT_VERSION` is
  bumped. The generation queue passes the card's note kind. Each cloze card keeps its own check set.
- IPC channels `cards:createCloze`, `cards:previewCloze`, `cards:editCloze`. No UI yet.

## Capabilities

### New Capabilities

- `cloze-cards`: the cloze passage syntax and its errors, how a gap number becomes a card's question and answer,
  creating, previewing and editing cloze notes.

### Modified Capabilities

- `marking-checks`: the generator gains a cloze-aware message (new requirement; existing requirements unchanged).
- `card-notes`: "Editing a note" limits regenerating every card and refusing blank fields to reverse notes, and
  points cloze notes to "Editing a cloze note".

## Impact

- New `src/shared/cloze.ts` (+ tests); `src/shared/cardNotes.ts` cloze branch; `src/shared/types.ts` (preview and
  edit result types, additive); `src/shared/ipc.ts` and `src/main/ipc.ts` (three channels, additive).
- `src/main/services/cards.ts` (createCloze, previewCloze, editCloze, editNote extended), `src/main/services/
  generation.ts` and `src/main/prompts/generator.ts` (cloze message, version bump).
- No migration and no repo change: the notes table from the reverse-cards change already stores cloze notes.

## Assumptions

- **Gap numbers run from 1 to 999** and at most 20 different numbers may appear in one passage; the number value
  itself need not be consecutive (`c1`, `c3` makes ordinals 1 and 3).
- **Whitespace inside a gap is trimmed**, as is the passage itself; an empty hint (`{{c1::text::}}`) counts as no
  hint. A gap's text cannot contain `}}`; the first `::` inside a gap separates text from hint.
- **The extra field is stored on the note only.** It does not change any card's question or answer and is not sent to
  the generator, so editing only the extra leaves every card untouched.
- **Which numbers are new or removed is decided against the note's previous passage**, not its current cards: a gap
  whose card was deleted on its own is not recreated by a later edit that keeps that gap, matching how a reverse
  note does not recreate a deleted card.
- **Cards for new gap numbers** go in the deck of the note's lowest-ordinal card and get that card's tags.
- **"Unchanged" means the card's own gaps are unchanged** (hidden text and hint of each of its gaps, in order). Its
  checks are grounded in the hidden text, so text around the gap changing (another gap's text, wording elsewhere)
  only refreshes its materialised question without regenerating checks or touching its schedule. This is what makes
  card 1 keep its checks when gap 2 changes. A hint change regenerates, since it changes what the question asks.
- **Reverse notes keep their behaviour**: editing a reverse note still re-derives and regenerates every card it has,
  even unchanged ones. Only cloze notes skip unchanged cards.
- **Cloze cards are edited through their note**: editing one cloze card's text stays refused ("Edit this card's note
  instead"), since a card's question cannot be turned back into a whole passage.
- **previewCloze throws on an invalid passage** (the same readable message createCloze gives) instead of returning
  errors; the renderer can call `parseCloze` directly for live validation.
