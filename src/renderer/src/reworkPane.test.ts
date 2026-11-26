import { describe, expect, it } from 'vitest'
import { CHAT_TRANSCRIPT_MAX } from '@shared/ipc'
import { REWORK_TOO_LONG, reworkPane, reworkSendBlocked } from './reworkPane'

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
