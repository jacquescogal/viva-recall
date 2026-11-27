# Design: cloze cards

## Context

The reverse-cards change added `notes` (kind `reverse` | `cloze`, fields JSON) and `cards.note_id`/`note_ord`, with
the note-kind switch in `src/shared/cardNotes.ts` refusing `cloze`. Cards keep materialised question/answer and stay
kind `free`, each with its own check set. This change fills in the cloze kind; it needs no migration and no repo
change.

## Decisions

### Parser in `src/shared/cloze.ts`

Shared so the renderer (later Write cards and card page tasks) can validate and render live without IPC. A single
left-to-right scan finds `{{c<digits>::`, then the first `}}` after it. Another opener before that `}}` is a nested
gap; no `}}` at all is an unclosed gap. Inside, the first `::` separates text from hint. Text outside gaps is kept
verbatim (a stray `}}` or `{{` that does not start a gap is ordinary text).

Exported API (documented in the module):

- `CLOZE_MAX_NUMBERS = 20`, `CLOZE_MAX_GAP_NUMBER = 999`
- `interface ClozeGap { n: number; text: string; hint: string | null; start: number; end: number }` (offsets into
  the parsed text, end exclusive)
- `parseCloze(text): { ok: true; gaps: ClozeGap[]; numbers: number[] } | { ok: false; errors: string[] }` —
  numbers ascending and distinct.
- `clozeCard(text, n): { question: string; answer: string }` — throws on an invalid passage or a number it lacks.
- `clozeCards(text): { ord; question; answer }[]` — one per number, ascending; throws on an invalid passage.
- `clozePassage(text): string` — every gap filled in; throws on an invalid passage.
- `CLOZE_GAP = '[…]'`.

Errors are collected (all problems found in one scan, each once) so an editor can show them together; services
join them with `; ` into one thrown message, as the reverse path does.

### Note fields and the kind switch

A cloze note's fields are exactly `{ text, extra }`. `text` is trimmed and must parse; `extra` is trimmed and may be
blank. `deriveNoteCards('cloze', …)` is `clozeCards(text)`. `fieldsFromCardText('cloze', …)` stays `null`, so
`editText` keeps refusing cloze cards: a single card's question does not determine the whole passage.

### One edit path for notes

`editNote` becomes a thin wrapper around a private `reviseNote(noteId, fields, keepSchedule, expectKind?)`, which
reads the note inside `repo.tx` (fixing the read-outside-transaction found in review) and:

1. validates the fields for the note's kind;
2. diffs (`noteChanges`) the new derived cards against the note's cards and its previous passage:
   - **removed**: existing cards whose ordinal the new fields no longer derive;
   - **added**: derived ordinals the previous fields did not derive (no card yet);
   - **changed / unchanged**: existing cards with a derived ordinal. A cloze card is unchanged when its own gaps
     (text and hint of each, in order) match the previous passage's; its question is then rewritten in place to the
     new passage with checks, status and schedule kept. Otherwise it is changed. Reverse notes treat every remaining
     card as changed, keeping their specified behaviour;
3. saves the fields, updates changed cards (resetting schedules when asked), creates added cards in the deck of the
   lowest-ordinal existing card with its tags, deletes removed cards (after creating, so the note never loses its
   last card mid-edit), and enqueues changed + added cards last.

`previewCloze(text, noteId?)` runs steps 1–2 without writing. The same diff therefore drives the preview and the
save, so what the preview reports is what saving does (as long as nothing changed in between).

`editCloze(noteId, text, extra, keepSchedule)` checks the note is a cloze note and returns `ClozeEditResult`
(`{ note: NoteDetail, added, changed, unchanged, removed }`). Deletions with nothing to enqueue notify the renderer
through `onChange(null)`.

### Generator

`generatorUserMessage(question, answer, opts?: { noteKind?: NoteKind | null })` prefixes, for `cloze`, a short block
explaining the gap passage, that `answer_key` is the fill, that key points come from the hidden text and that
misconceptions are plausible wrong fill-ins. The system prompt is unchanged, so standalone and reverse cards get the
same message as before; the version still bumps because the generator's input changed for some cards.
`generateCheckSet(llm, q, a, opts?)` passes it through; `GenerationQueue.run` passes `card.note?.kind`.

### IPC

Additive: `cards:createCloze [deckId, text, extra, tags?]`, `cards:previewCloze [text, noteId?]`,
`cards:editCloze [noteId, text, extra, keepSchedule]`. Size limits only; rules are checked in main so errors are
readable. The preload bridge is generic (it exposes every channel in `CHANNELS`), so it needs no change.

## Risks / Trade-offs

- An unchanged cloze card keeps checks written for its old surrounding passage. They are grounded in the hidden text,
  which did not change, so they stay valid; a passage rewritten around the same gap keeps its checks too. The learner
  can regenerate the card if they want fresh ones.

- A gap whose card was deleted alone is not recreated while the gap stays in the passage (decided against the
  previous passage). This mirrors reverse notes; the learner can drop and re-add the gap to get it back.
- Preview and save are separate calls; the save re-diffs inside its transaction, so a concurrent change cannot make
  it delete something the preview did not report beyond what the current note justifies.
