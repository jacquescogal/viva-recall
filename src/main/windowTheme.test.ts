import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { memoryRepo } from './testing/helpers'
import {
  LEGACY_WINDOW_THEME_SETTING,
  parseWindowTheme,
  storedWindowTheme,
  WINDOW_BACKGROUNDS,
  WINDOW_THEME_SETTING,
  windowBackground
} from './windowTheme'

describe('native window background', () => {
  it('saved Dark gives a dark background whatever the OS prefers', () => {
    expect(windowBackground('dark', false)).toBe(WINDOW_BACKGROUNDS.dark)
    expect(windowBackground('dark', true)).toBe(WINDOW_BACKGROUNDS.dark)
  })

  it('saved Light gives a light background whatever the OS prefers', () => {
    expect(windowBackground('light', true)).toBe(WINDOW_BACKGROUNDS.light)
  })

  it('System follows the OS scheme', () => {
    expect(windowBackground('system', true)).toBe(WINDOW_BACKGROUNDS.dark)
    expect(windowBackground('system', false)).toBe(WINDOW_BACKGROUNDS.light)
  })

  it('no saved choice (or an unrecognised one) is System', () => {
    const repo = memoryRepo()
    expect(parseWindowTheme(repo.getSetting(WINDOW_THEME_SETTING))).toBe('system')
    expect(parseWindowTheme('sepia')).toBe('system')
    repo.setSetting(WINDOW_THEME_SETTING, 'dark')
    expect(parseWindowTheme(repo.getSetting(WINDOW_THEME_SETTING))).toBe('dark')
  })

  it('the choice is stored under the namespaced appearance.theme key', () => {
    expect(WINDOW_THEME_SETTING).toBe('appearance.theme')
  })

  it('only a legacy theme setting: the window background uses it', () => {
    const repo = memoryRepo()
    repo.setSetting(LEGACY_WINDOW_THEME_SETTING, 'dark')
    expect(storedWindowTheme(repo)).toBe('dark')
    expect(windowBackground(storedWindowTheme(repo), false)).toBe(WINDOW_BACKGROUNDS.dark)
  })

  it('the namespaced setting wins over the legacy one', () => {
    const repo = memoryRepo()
    repo.setSetting(LEGACY_WINDOW_THEME_SETTING, 'dark')
    repo.setSetting(WINDOW_THEME_SETTING, 'light')
    expect(windowBackground(storedWindowTheme(repo), true)).toBe(WINDOW_BACKGROUNDS.light)
  })

  it('no setting at all is System', () => {
    expect(storedWindowTheme(memoryRepo())).toBe('system')
  })

  it('matches the --bg colour token in styles.css', () => {
    const css = readFileSync(resolve(__dirname, '../renderer/src/styles.css'), 'utf8')
    expect(css).toContain(`--bg: light-dark(${WINDOW_BACKGROUNDS.light}, ${WINDOW_BACKGROUNDS.dark});`)
  })
})
