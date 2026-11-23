# Design

## Context

Both chats render agent text as a React text child inside `.msg` (`white-space: pre-wrap`). Appeal messages are shown at `Appeal.tsx:170-173`, after the ```` ```proposal ```` block is stripped. Repair messages are shown at `Repair.tsx:70-72`, after the ```` ```options ```` block is stripped. The proposal explanation (`Appeal.tsx:211`) and repair option explanations (`Repair.tsx`, `o.explanation`) are rendered the same way. The renderer has no markdown dependency. Vitest runs only `src/**/*.test.ts` in a `node` environment, so anything that needs tests has to be a plain TS function, not a component.

## Goals / Non-Goals

**Goals:**
- A small, safe, inline-only formatter shared by both chats.
- Logic that can be unit tested without a DOM.

**Non-Goals:**
- Block markdown: headings, lists, tables, blockquotes, fenced code other than the stripped proposal/options blocks.
- Links, images, autolinking.
- Formatting user-typed text, card questions or answers, or check text.

## Decisions

### 1. Hand-written tokenizer instead of `react-markdown` / `marked`
`parseInline(text): Span[]` lives in `src/renderer/src/inlineFormat.ts`, where `Span = { kind: 'text' | 'bold' | 'italic' | 'code'; text: string; children?: Span[] }`. A small `<Formatted text={…} />` component in `components/ui.tsx` maps spans to `<strong>`, `<em>`, `<code>` and plain strings.

- *Why:* we need three inline marks. A full markdown library adds dependencies and also renders headings, lists and links, which the spec says must stay as text. Turning those off again is more config than writing the parser.
- *Safety:* the output is React elements with string children, so there is no `dangerouslySetInnerHTML` and no sanitizer. HTML in agent text is escaped by React.
- *Alternative rejected:* `marked` plus a sanitizer plus `innerHTML`. It needs more code, and a sanitizer becomes a security surface we'd have to maintain.

### 2. Tokenizing rules (conservative, CommonMark-flavoured)
Precedence follows CommonMark: code first, then bold, then italic.
- **Code** `` `…` ``: a single-backtick span with non-empty contents. Its contents are literal and never formatted further.
- **Bold** `**…**`: the opening `**` must be followed by a non-space and the closing `**` preceded by a non-space. The contents are parsed again for italic and code. `__bold__` is not supported, since the agents don't use it.
- **Italic** `*…*`: same flanking rule as bold. This keeps `2 * 3 = 6` as text.
- **Italic** `_…_`: only when the `_` is not between two word characters. This keeps check IDs and identifiers like `off_target` or `fix_type` as text, which matters because the agents mention those often.
- Markers never span a newline. An opener with no valid closer on the same line stays literal.
- Everything else, `#`, `-`, `[`, `<`, passes through unchanged as text.

*Why:* when unsure, leave the text alone. A missed bold looks no worse than today's bug, but a false italic hides characters the learner needed to see.

### 3. Formatting happens at display time only
Transcripts keep the raw model text. Formatting is applied when a message is rendered, so old appeals and repair sessions are fixed with no migration, and the stored transcript stays exactly what the model returned (useful for debugging and prompt replay).

### 4. Apply only to agent-authored text
`<Formatted>` wraps `msg.role === 'assistant'` content (after the existing block strip), `p.explanation` and `o.explanation`. User messages, the `[system]` placeholder, option labels, card text and check diffs keep plain rendering. A learner quoting `**x**` should see what they typed.

### 5. Prompt nudge, with version bump
Add one line under "Talking with the learner" (appeal) and "How to talk" (repair): plain sentences, no headings, lists or tables, bold only to quote the answer key or name a check. Bump `APPEAL_PROMPT_VERSION` and `REPAIR_PROMPT_VERSION`.

*Why both renderer and prompt:* the renderer fixes what the model does write. The prompt keeps it from writing headings and bullets that the renderer deliberately leaves as text.

### 6. Styling
`.msg code` gets the existing mono font, a subtle background and small padding, using the existing CSS tokens so it reads on both the assistant and system bubble colours. `<strong>` and `<em>` need no new CSS.

## Risks / Trade-offs

- [The model uses markdown we don't render (lists, `###`)] → Shown as plain text, still readable thanks to `pre-wrap`. The prompt nudge makes it rarer.
- [False positives: a `*` used as a multiplication sign or a footnote marker] → The flanking rules and the no-newline rule keep most of these literal. Unit tests cover the common cases.
- [Nested or overlapping markers such as `**a *b** c*`] → Handled left to right. Any marker left unmatched shows as a literal. The output is never mangled, at worst it's unformatted.
- [The prompt version bump changes nothing stored] → Expected. The version is metadata only.

## Migration Plan

None. This is a display-only change and needs no data or schema changes. To roll back, revert the commits.
