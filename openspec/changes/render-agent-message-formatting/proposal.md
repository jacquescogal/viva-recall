# Proposal

## Why

The appeal and repair agents write markdown, mostly `**bold**` around quotes from the answer key, but the chats show their text verbatim. Learners see raw asterisks ("The key says **"As a dwarf planet."**"), which looks broken, and the emphasis the agent meant is lost.

## What Changes

- Agent-written text in the appeal chat and the repair chat renders inline emphasis: `**bold**`, `*italic*` / `_italic_` and `` `code` ``.
- The same formatting applies to other agent-written prose shown with those chats: the appeal proposal's explanation and each repair option's explanation.
- All other markdown (headings, lists, tables, links, raw HTML) is still shown as plain text. Agent text never becomes live HTML or links.
- Line breaks are kept as they are today.
- Saved transcripts render the same way. No data migration is needed, since formatting happens only at display time.
- The appeal and repair prompts ask for short plain sentences, with bold used only to quote the answer key or name a check. This keeps replies within what the chats can render.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `grade-appeals`: adds a requirement on how the appeal agent's messages and proposal explanation are displayed.
- `card-repair`: adds a requirement on how the repair assistant's messages and option explanations are displayed.

## Impact

- Renderer: `src/renderer/src/screens/Appeal.tsx` (chat bubbles, proposal explanation) and `src/renderer/src/screens/Repair.tsx` (chat bubbles, option explanations). Plus a new shared inline-formatting helper with unit tests.
- Prompts: `src/main/prompts/appeal.ts` and `src/main/prompts/repair.ts` get a formatting instruction. The prompt version strings are bumped.
- Dependencies: none added.
- Data and IPC: unchanged.
