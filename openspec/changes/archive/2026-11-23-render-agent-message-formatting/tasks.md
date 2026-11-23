# Tasks

## 1. Inline formatter

- [x] 1.1 Add `src/renderer/src/inlineFormat.ts` with `parseInline(text): Span[]` implementing the rules in design.md §2 (code > bold > italic; flanking rules; `_` not inside words; no markers across newlines; unmatched markers stay literal); verify with `npm test`
- [x] 1.2 Add `src/renderer/src/inlineFormat.test.ts` covering every scenario in both delta specs: bold quote, italic `*`/`_`, inline code (contents literal), `2 * 3 = 6`, unclosed `**`, `off_target`/`fix_type` untouched, `## Heading` / `- item` / `[link](…)` / `<b>`/`<img …>` kept as text, newlines preserved, bold containing code; verify `npm test` passes
- [x] 1.3 Add `<Formatted text={…} />` to `src/renderer/src/components/ui.tsx` mapping spans to `<strong>`/`<em>`/`<code>`/strings (no `dangerouslySetInnerHTML`); add `.msg code` styling in `styles.css` using existing tokens; verify `npm run typecheck` passes

## 2. Appeal chat

- [x] 2.1 In `Appeal.tsx`, wrap assistant message content (after the proposal-block strip) and `p.explanation` in `<Formatted>`; leave user messages and the `[system]` placeholder plain; verify in the running app that an assistant reply with `**"As a dwarf planet."**` shows bold without asterisks and a user message with `**x**` keeps its asterisks
- [x] 2.2 In `src/main/prompts/appeal.ts`, add the plain-prose instruction under "Talking with the learner" and bump `APPEAL_PROMPT_VERSION`; add an assertion in `src/main/services/appeals.test.ts` (or a new prompt test) that the built prompt contains the instruction; verify `npm test` passes

## 3. Repair chat

- [x] 3.1 In `Repair.tsx`, wrap assistant message content (after the options-block strip) and each `o.explanation` in `<Formatted>`; leave option labels and user messages plain; verify in the running app that bold/italic in a repair reply and option explanation render without markers
- [x] 3.2 In `src/main/prompts/repair.ts`, add the plain-prose instruction under "How to talk" and bump `REPAIR_PROMPT_VERSION`; add an assertion in `src/main/services/repair.test.ts` that the built prompt contains it; verify `npm test` passes

## 4. Integration check

- [x] 4.1 Reopen an existing appeal with a saved transcript containing `**…**` and confirm it renders formatted with no migration; run `npm test` and `npm run typecheck`, and `openspec validate render-agent-message-formatting --strict`

## Workflow follow-up

- Sync the delta specs into `openspec/specs/grade-appeals` and `openspec/specs/card-repair` and archive the change once implemented.
