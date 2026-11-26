# Proposal

## Why

The T-030 review found two gaps in the question rework chat: the prompt's tag escaping misses tag sequences with whitespace after `<` or after `/` (for example `< /reason>` or `</ reason>`), which a model may still read as a tag, and the "conversation is too long" notice never goes away once shown. It also flagged an import out of order in CardDetail.tsx.

## What Changes

- Widen the tag neutralisation in the question rework prompt so `<`, optional whitespace, an optional `/`, optional whitespace and a tag name (`question`, `answer`, `option`, `reason`, any case) is neutralised. Only the `<` is replaced, so the rest of the user's text is kept as written.
- Clear the too-long notice in the question rework chat when a later send succeeds and when the conversation starts afresh. The decision goes in a pure, tested helper in `reworkPane.ts`.
- Move the `../reworkPane` import in `CardDetail.tsx` above the `./` imports. This is code style only and needs no spec change.

## Capabilities

### New Capabilities

### Modified Capabilities
- `card-repair`: the rework prompt neutralises spaced tag variants, and the rework chat clears its too-long notice after a successful send or when the conversation resets.

## Impact

- `src/main/prompts/repair.ts` (`escapeTagged`) and `src/main/prompts/prompts.test.ts`
- `src/renderer/src/reworkPane.ts` (new notice helper) and `src/renderer/src/reworkPane.test.ts`
- `src/renderer/src/screens/Repair.tsx` (`QuestionReworkChat`)
- `src/renderer/src/screens/CardDetail.tsx` (import order only)

## Assumptions

- "The conversation is reset" means the chat starts a fresh conversation. The only way to do that today is to close the chat and press Fix with assistant again. That remounts the chat, and the chat's opening turn applies the reset. No new reset control is added.
- A send attempt that is not blocked leaves the notice alone. The notice clears only once the send succeeds, as the acceptance criterion says. A failed send leaves it as it was.
