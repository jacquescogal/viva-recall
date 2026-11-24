# Tasks

## 1. Shared tree helper

- [x] 1.1 Add `src/shared/deckTree.ts` (tree order, depth, " / " paths, descendants, search match; orphans/cycles become top-level) with `src/shared/deckTree.test.ts` covering ordering, paths, search by name and by path, and descendants — verify with `npm test`

## 2. Deck picker

- [x] 2.1 Render the indented tree when the search is empty and path-labelled matches when searching; show full paths in the single-select label and chips — verify by typecheck and the helper tests
- [x] 2.2 Hide "Create deck" only on a top-level-name or full-path match; keep creation top-level; add the optional "Top level" row for single mode — verify by typecheck and the helper tests
- [x] 2.3 Add indentation styles in `styles.css` (picker rows and Manage decks names indent by `--tree-indent` per depth) — verify by inspecting the rendered rows in `npm run dev` (not run headless here; checked by code review)

## 3. Manage decks

- [x] 3.1 List decks as a tree with rolled-up counts and add "New subdeck" and "Move to…" (self and descendants excluded, "Top level" offered) — verify by typecheck
- [x] 3.2 Show a readable refusal when deleting a deck with subdecks, and show deck paths in the card table — verify by typecheck

## 4. Verification

- [x] 4.1 Run `npm test`, `npm run typecheck` and `openspec validate t004-deck-tree-ui --strict`; all pass
