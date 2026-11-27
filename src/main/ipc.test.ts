import { describe, expect, it } from 'vitest'
import type { AppContext } from './context'
import { CHANNELS } from '@shared/ipc'
import { DEFAULT_CONFIG } from './config'
import { buildHandlers } from './ipc'
import { memoryRepo } from './testing/helpers'
import { LEGACY_WINDOW_THEME_SETTING, WINDOW_THEME_SETTING } from './windowTheme'

describe('appearance:setTheme handler', () => {
  const setup = () => {
    const repo = memoryRepo()
    // No sender window: the handler stores the choice and skips recolouring.
    const handlers = buildHandlers({ repo } as unknown as AppContext, () => undefined)
    return { repo, handlers }
  }

  it("stores 'dark' under appearance.theme", () => {
    const { repo, handlers } = setup()
    handlers['appearance:setTheme']('dark')
    expect(repo.getSetting(WINDOW_THEME_SETTING)).toBe('dark')
    expect(repo.getSetting(LEGACY_WINDOW_THEME_SETTING)).toBeUndefined()
  })

  it('rejects an invalid value and stores nothing', () => {
    const { repo, handlers } = setup()
    expect(() => handlers['appearance:setTheme']('sepia' as never)).toThrow('Invalid theme')
    expect(repo.getSetting(WINDOW_THEME_SETTING)).toBeUndefined()
    expect(repo.getSetting(LEGACY_WINDOW_THEME_SETTING)).toBeUndefined()
  })
})

describe('daily limit channels', () => {
  it('decks:setLimits sets and clears overrides; its schema allows 0–9999 or null', () => {
    const repo = memoryRepo()
    const handlers = buildHandlers({ repo } as unknown as AppContext, () => undefined)
    const bio = repo.createDeck('Bio')
    expect(handlers['decks:setLimits'](bio.id, { newPerDay: 5, reviewsPerDay: null })).toMatchObject({ new_per_day: 5, reviews_per_day: null })
    const schema = CHANNELS['decks:setLimits']
    expect(schema.safeParse([bio.id, { newPerDay: null, reviewsPerDay: 9999 }]).success).toBe(true)
    expect(schema.safeParse([bio.id, { newPerDay: 10000, reviewsPerDay: null }]).success).toBe(false)
    expect(schema.safeParse([bio.id, { newPerDay: -1, reviewsPerDay: null }]).success).toBe(false)
  })

  it('study:due accepts an optional options argument', () => {
    const schema = CHANNELS['study:due']
    expect(schema.safeParse([[], undefined, 0]).success).toBe(true)
    expect(schema.safeParse([[], undefined, 0, { ignoreLimits: true }]).success).toBe(true)
    expect(schema.safeParse([[], undefined, 0, { ignoreLimits: 'yes' }]).success).toBe(false)
  })

  it('config:save accepts an older payload without limits and refuses limits outside 0–9999', () => {
    const { limits: _, ...older } = DEFAULT_CONFIG
    expect(CHANNELS['config:save'].safeParse([older]).success).toBe(true)
    expect(CHANNELS['config:save'].safeParse([{ ...DEFAULT_CONFIG, limits: { newPerDay: 10000, reviewsPerDay: 1 } }]).success).toBe(false)
  })
})
