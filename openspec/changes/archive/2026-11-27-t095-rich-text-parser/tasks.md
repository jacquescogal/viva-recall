# Tasks

## 1. Parser

- [x] 1.1 Tree types, block pass (paragraphs, breaks, lists, fenced code) in `src/shared/richText.ts`; tests for the paragraph, list and code block scenarios
- [x] 1.2 Inline pass (escapes, code spans, maths, images, emphasis with flanking and depth cap) and `parseInline`; tests for the emphasis, code, maths, escape, HTML and image scenarios

## 2. Views and references

- [x] 2.1 `toPlainText`, `toModelText`, `mediaRefs`, `mediaRef`, `isMediaHash`, `MEDIA_REF`; tests for the plain-text, model-text, referenced-image and cloze scenarios

## 3. Robustness

- [x] 3.1 Fuzz test (random marker strings never throw) and long-input tests (unclosed `$$`, unmatched and nested markers, about 200k characters per adversarial shape parsed within a fixed 5 s budget)
- [x] 3.2 `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `openspec validate t095-rich-text-parser --strict` and `openspec validate --specs --strict` pass
