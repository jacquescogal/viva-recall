import { describe, expect, it } from 'vitest'
import { CHAT_TRANSCRIPT_MAX } from '@shared/ipc'
import { REWORK_TOO_LONG, reworkNotice, reworkPane, reworkSendBlocked } from './reworkPane'

const ctx = { question: 'When did it end?' }

describe('rework pane transitions', () => {
  it('opens with the rework it was given', () => {
    expect(reworkPane(null, { type: 'open', rework: ctx })).toBe(ctx)
  })

  it('closes when the card type switches, and stays closed on switching back', () => {
    const toFree = reworkPane(ctx, { type: 'modeSwitch', from: 'mcq', to: 'free' })
    expect(toFree).toBeNull()
    expect(reworkPane(toFree, { type: 'modeSwitch', from: 'free', to: 'mcq' })).toBeNull()
  })

  it('stays open when the card type is picked again unchanged', () => {
    expect(reworkPane(ctx, { type: 'modeSwitch', from: 'mcq', to: 'mcq' })).toBe(ctx)
  })

  it('closes when the question is edited', () => {
    expect(reworkPane(ctx, { type: 'questionEdit' })).toBeNull()
  })

  it('closes when the card reloads', () => {
    expect(reworkPane(ctx, { type: 'cardReload' })).toBeNull()
  })

  it('closes on close, accept and submit', () => {
    for (const type of ['close', 'accept', 'submit'] as const) expect(reworkPane(ctx, { type })).toBeNull()
  })
})

describe('rework send guard', () => {
  const msgs = (n: number) => Array.from({ length: n }, () => ({ role: 'user', content: 'x' }))

  it('lets a message through while there is room', () => {
    expect(reworkSendBlocked([])).toBeNull()
    expect(reworkSendBlocked(msgs(CHAT_TRANSCRIPT_MAX - 1))).toBeNull()
  })

  it('returns a readable too-long notice at the cap', () => {
    expect(reworkSendBlocked(msgs(CHAT_TRANSCRIPT_MAX))).toBe(REWORK_TOO_LONG)
    expect(REWORK_TOO_LONG).toMatch(/too long/)
    expect(REWORK_TOO_LONG).not.toMatch(/zod|invalid|array/i)
  })
})

describe('rework too-long notice', () => {
  const msgs = (n: number) => Array.from({ length: n }, () => ({ role: 'user', content: 'x' }))

  it('appears when a send is blocked at the cap', () => {
    expect(reworkNotice(null, { type: 'send', transcript: msgs(CHAT_TRANSCRIPT_MAX) })).toBe(REWORK_TOO_LONG)
  })

  it('does not appear for a send with room', () => {
    expect(reworkNotice(null, { type: 'send', transcript: msgs(1) })).toBeNull()
  })

  it('stays until the send actually succeeds', () => {
    expect(reworkNotice(REWORK_TOO_LONG, { type: 'send', transcript: msgs(1) })).toBe(REWORK_TOO_LONG)
  })

  it('clears after a successful send', () => {
    expect(reworkNotice(REWORK_TOO_LONG, { type: 'sent' })).toBeNull()
  })

  it('clears when the conversation is reset', () => {
    expect(reworkNotice(REWORK_TOO_LONG, { type: 'reset' })).toBeNull()
  })
})
