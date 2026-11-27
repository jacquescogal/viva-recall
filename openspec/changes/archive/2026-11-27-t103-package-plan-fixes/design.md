# Design

## Context

See the archived `t103-package-plan` design. This follow-up applies R-040 (no cloze or reverse cards) and the review's
robustness findings.

## Decisions

1. **Free cards only.** The planner takes a standard note's lowest-id template-0 card and plans one free card from the
   mapped fields. Template-1 cards are counted as `skippedCards.reverse`, templates 2+ as `skippedCards.extraTemplates`
   (both only for notes that are imported). A note with no template-0 card is `skipped.reverseOnly` if it has a
   template-1 card, else `skipped.noCards`. Cloze note types' notes are `skipped.cloze`. `planClozeNote`, the cloze
   mapping (Text/Extra) and `relaxGaps` are removed.
2. **Skip messages.** `PACKAGE_SKIP_MESSAGES` holds one sentence per reason; the plan's `skipReasons` and each note
   type's `skipped` list the non-zero counts with their unit (notes or cards) and message, so the preview needs no
   wording of its own.
3. **Nesting cap.** In the inline tree builder, an open tag for a mark already open is ignored and so is its matching
   close (counted per mark). Bold and italic can then nest at most two deep, so the recursive serializers are bounded.
4. **Linear scans.** Every search for a closing delimiter (`\)`, `\]`, `-->`, `>`, `]`, `</script`/`</style`) goes
   through a forward finder that reuses a found position while it is still ahead and remembers when there is none, so
   all searches together cost one pass. Tags are only matched when a `>` follows; `[sound:` and `<img` use index scans
   instead of regexes that rescan to the end; tags inside maths are stripped with `<[^<>]*>`; span whitespace is
   measured by a loop, not a backtracking `\s*$`.
5. **Field size cap.** `PACKAGE_FIELD_MAX_CHARS` (1,000,000 UTF-16 units, about 1 MB, defined in `media.ts`) is
   checked before conversion; a longer mapped field makes its note invalid. Image inspection skips such fields, but
   still inspects unmapped fields so a mapping change in the preview never needs a re-read.
6. **No per-item rescans in the planner.** Planned images are looked up in one hash -> image map built once per plan;
   duplicate keys, tags and decks use sets and maps. A second template-0 card (damaged package) is counted under
   `extraTemplates`.

## Risks / Trade-offs

- [`<b><b>x</b> y</b>` loses the inner bold's own span] → it is bold either way; the output is the same text.
- [Time budget tests can be flaky on slow machines] → budgets are generous (1.5 s for inputs that take ~20-100 ms).
