# Design

## Context

`escapeTagged` replaces `<` + optional `/` + tag name, so `< /reason>` and `</ reason>` get through. `QuestionReworkChat` keeps `tooLong` in local state and sets it from `reworkSendBlocked`, but nothing ever clears it. The renderer has no component-test harness, so any decision logic has to live in pure helpers.

## Goals / Non-Goals

**Goals:** neutralise spaced tag variants, and clear the notice on a successful send or a reset, with the logic unit-tested.

**Non-Goals:** escaping arbitrary HTML, or adding a reset button to the chat.

## Decisions

- **Replace only the `<`.** The pattern is a lookahead: `/<(?=\s*\/?\s*(question|answer|option|reason)\b)/gi` becomes `&lt;`. This keeps the user's spacing and slash exactly as written, and the existing `x&lt;/reason>` output stays the same. The alternative was to rewrite the whole match to a normalised form, but that would change the user's text for no gain.
- **A notice reducer.** `reworkNotice(notice, event)` in `reworkPane.ts` handles three events. `send` with the transcript returns the blocked notice, or keeps the current one when there is room. `sent` returns null. `reset` returns null. `QuestionReworkChat` sends `reset` when it starts a conversation, `send` before each send, and `sent` after a successful turn. This matches how `reworkPane` already models the pane's transitions.

## Risks / Trade-offs

- [The `\s*` lookahead also matches text such as `<   answer` in ordinary prose] → that is the intended effect. Only the `<` changes, so the text stays readable.
