import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyThemeChoice,
  DEFAULT_THEME,
  loadThemeChoice,
  parseThemeChoice,
  resolveTheme,
  saveThemeChoice,
  THEME_CHOICES,
  THEME_STORAGE_KEY,
  themeAttribute
} from './theme'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v))
  }
}

function fakeRoot() {
  const attrs = new Map<string, string>()
  return {
    attrs,
    setAttribute: (k: string, v: string) => void attrs.set(k, v),
    removeAttribute: (k: string) => void attrs.delete(k)
  }
}

const throwing = {
  getItem: () => {
    throw new Error('denied')
  },
  setItem: () => {
    throw new Error('quota')
  }
}

describe('theme choices', () => {
  it('offers Light, Dark and System in that order', () => {
    expect(THEME_CHOICES.map((c) => c.label)).toEqual(['Light', 'Dark', 'System'])
  })
})

describe('fresh install follows the OS', () => {
  it('defaults to System with nothing saved', () => {
    expect(DEFAULT_THEME).toBe('system')
    expect(loadThemeChoice(memoryStorage())).toBe('system')
    expect(loadThemeChoice(undefined)).toBe('system')
  })

  it('System resolves to the OS scheme', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('System sets no data-theme so the media query decides', () => {
    expect(themeAttribute('system')).toBeNull()
  })

  it('treats unrecognised saved values as System', () => {
    for (const raw of ['', 'Dark', 'blue', null, undefined, 42]) expect(parseThemeChoice(raw)).toBe('system')
    expect(loadThemeChoice(memoryStorage({ [THEME_STORAGE_KEY]: 'sepia' }))).toBe('system')
  })

  it('falls back to System when storage throws', () => {
    expect(loadThemeChoice(throwing)).toBe('system')
  })
})

describe('explicit choice overrides the OS', () => {
  it('Light while the OS is dark is light', () => {
    expect(resolveTheme('light', true)).toBe('light')
  })

  it('Dark while the OS is light is dark', () => {
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('applying a choice sets data-theme immediately, and System clears it', () => {
    const root = fakeRoot()
    applyThemeChoice(root, 'light')
    expect(root.attrs.get('data-theme')).toBe('light')
    applyThemeChoice(root, 'dark')
    expect(root.attrs.get('data-theme')).toBe('dark')
    applyThemeChoice(root, 'system')
    expect(root.attrs.has('data-theme')).toBe(false)
  })
})

describe('persistence across restarts', () => {
  it('round-trips every choice', () => {
    for (const { value } of THEME_CHOICES) {
      const storage = memoryStorage()
      expect(saveThemeChoice(storage, value)).toBe(true)
      expect(loadThemeChoice(storage)).toBe(value)
    }
  })

  it('Light then System is remembered as System', () => {
    const storage = memoryStorage()
    saveThemeChoice(storage, 'light')
    saveThemeChoice(storage, 'system')
    expect(loadThemeChoice(storage)).toBe('system')
  })

  it('reports failure instead of throwing when storage is unavailable', () => {
    expect(saveThemeChoice(throwing, 'dark')).toBe(false)
    expect(saveThemeChoice(undefined, 'dark')).toBe(false)
  })
})

describe('pre-paint script (public/theme-init.js)', () => {
  const src = readFileSync(resolve(__dirname, '../public/theme-init.js'), 'utf8')
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8')

  function runInit(storage: unknown) {
    const root = fakeRoot()
    new Function('localStorage', 'document', src)(storage, { documentElement: root })
    return root.attrs.get('data-theme') ?? null
  }

  it('is a classic script in <head>, before the app bundle', () => {
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head).toMatch(/<script src="\.\/theme-init\.js"><\/script>/)
    expect(html.indexOf('theme-init.js')).toBeLessThan(html.indexOf('type="module"'))
  })

  it('uses the same storage key as theme.ts', () => {
    expect(src).toContain(`'${THEME_STORAGE_KEY}'`)
  })

  it('agrees with theme.ts for every stored value', () => {
    for (const raw of ['light', 'dark', 'system', 'sepia', '']) {
      const expected = themeAttribute(parseThemeChoice(raw))
      expect(runInit(memoryStorage({ [THEME_STORAGE_KEY]: raw }))).toBe(expected)
    }
    expect(runInit(memoryStorage())).toBeNull()
  })

  it('a saved Dark is applied before the app loads', () => {
    expect(runInit(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }))).toBe('dark')
  })

  it('does not throw when storage is unavailable', () => {
    expect(runInit(throwing)).toBeNull()
  })
})

describe('styles.css tokens', () => {
  const css = readFileSync(resolve(__dirname, 'styles.css'), 'utf8')

  it('declares each colour token once, as a light-dark() pair', () => {
    const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')))
    for (const token of ['--bg', '--panel', '--ink', '--muted', '--line', '--accent', '--ok', '--bad', '--warn', '--info-bg']) {
      expect(root).toMatch(new RegExp(`${token}: light-dark\\(`))
      expect(css.split(`${token}:`).length - 1).toBe(1)
    }
    expect(css).not.toContain('@media (prefers-color-scheme')
  })

  it('follows the OS by default and can be forced either way', () => {
    expect(css).toMatch(/:root \{[^}]*color-scheme: light dark;/)
    expect(css).toMatch(/:root\[data-theme='light'\] \{ color-scheme: light; \}/)
    expect(css).toMatch(/:root\[data-theme='dark'\] \{ color-scheme: dark; \}/)
  })
})

describe('content security policy (index.html)', () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8')
  const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1] ?? ''
  const directives = csp.split(';').map((d) => d.trim().split(/\s+/))

  it('allows vr-media: in img-src and in no other directive', () => {
    const withMedia = directives.filter((d) => d.slice(1).includes('vr-media:')).map((d) => d[0])
    expect(withMedia).toEqual(['img-src'])
  })
})
