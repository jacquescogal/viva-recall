## 1. Writing and study

- [x] 1.1 Write cards: sticky "Also make 2 reworded questions" StickyOption (free text only, cost note), options built from both flags; Author tests
- [x] 1.2 Study: "Reworded" badge keyed on `StudyItem.variant`; Study test

## 2. Card page

- [x] 2.1 `VariantsList` component: list, Generate one more (limit and busy reasons), Delete, toggle, stale label with Recheck and Regenerate, variant_error, errors, focus and announcements
- [x] 2.2 Render it on CardDetail for free-text cards; `VariantsList.test.tsx` covering the scenarios; keep existing CardDetail tests passing

## 3. Appeals

- [x] 3.1 `appeals:context` returns `shown { text, kind }`; Appeal screen shows the question shown and the card's question; tests
- [x] 3.2 Appeal prompt names the kind and the confusing-rewording rule; bump `APPEAL_PROMPT_VERSION`; prompt tests
- [x] 3.3 Regression gate and confirm mark the disputed answer against the question shown; service tests

## 4. End to end

- [x] 4.1 Keyboard walkthrough variants steps, `card-variants` and `card-variants-stale` in EXPECTED_SHOTS; run test, typecheck, lint, e2e and openspec validate
