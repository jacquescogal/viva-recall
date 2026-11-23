import { describe, expect, it } from 'vitest'
import type { Card } from '@shared/types'
import { APPEAL_SYSTEM_BASE } from './appeal'
import { repairContext } from './repair'

// The chats render only inline emphasis, so both agents are told to write plain prose.
describe('agent formatting instructions', () => {
  it('appeal agent: plain sentences, bold only for quotes', () => {
    expect(APPEAL_SYSTEM_BASE).toContain('Write plain sentences: no headings, lists or tables.')
    expect(APPEAL_SYSTEM_BASE).toContain("Use **bold** only to quote the answer key or the learner's answer.")
  })

  it('repair assistant: plain sentences, bold only for quotes and check names', () => {
    const card = { question: 'Q?', answer: 'A.', status: 'needs_attention', status_reason: null } as unknown as Card
    const prompt = repairContext({ card, checkSet: undefined, ownBank: [] })
    expect(prompt).toContain('Plain sentences: no headings or tables.')
    expect(prompt).toContain("Use **bold** only to quote the card's text or name a check.")
  })
})
