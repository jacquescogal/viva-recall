import { describe, expect, it } from 'vitest'
import type { AppContext } from './context'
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
