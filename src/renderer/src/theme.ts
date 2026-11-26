/**
 * Light / Dark / System theme rules. Pure: storage and the root element are
 * passed in, so this runs under tests without a DOM.
 *
 * `public/theme-init.js` repeats the load-and-apply step as a classic script so
 * a saved Light/Dark choice is applied before first paint; `theme.test.ts`
 * keeps the two in step.
 */

export type ThemeChoice = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' }
]

/** localStorage key holding the user's choice. */
export const THEME_STORAGE_KEY = 'viva-recall.theme'
export const DEFAULT_THEME: ThemeChoice = 'system'
/** Media query reporting whether the OS prefers dark colours. */
export const DARK_QUERY = '(prefers-color-scheme: dark)'

/** A stored value as a choice; anything missing or unrecognised is System. */
export function parseThemeChoice(raw: unknown): ThemeChoice {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULT_THEME
}

/** The colours actually shown for a choice. */
export function resolveTheme(choice: ThemeChoice, osPrefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return osPrefersDark ? 'dark' : 'light'
  return choice
}

/** The System hint: the theme the OS gives, by its control label ("Following OS: Dark"). */
export function systemHint(osPrefersDark: boolean): string {
  const resolved = resolveTheme('system', osPrefersDark)
  return `Following OS: ${THEME_CHOICES.find((c) => c.value === resolved)!.label}`
}

/** The `data-theme` value for a choice; null means no attribute (follow the OS). */
export function themeAttribute(choice: ThemeChoice): ResolvedTheme | null {
  return choice === 'system' ? null : choice
}

type ReadStorage = Pick<Storage, 'getItem'>
type WriteStorage = Pick<Storage, 'setItem'>

export function loadThemeChoice(storage: ReadStorage | null | undefined): ThemeChoice {
  try {
    return parseThemeChoice(storage?.getItem(THEME_STORAGE_KEY))
  } catch {
    return DEFAULT_THEME
  }
}

/** Saves the choice; returns false if storage is unavailable (the theme still applies for this run). */
export function saveThemeChoice(storage: WriteStorage | null | undefined, choice: ThemeChoice): boolean {
  if (!storage) return false
  try {
    storage.setItem(THEME_STORAGE_KEY, choice)
    return true
  } catch {
    return false
  }
}

type ThemeRoot = Pick<Element, 'setAttribute' | 'removeAttribute'>

/** Sets or clears `data-theme` on the document root so styles.css picks the palette. */
export function applyThemeChoice(root: ThemeRoot, choice: ThemeChoice): void {
  const attr = themeAttribute(choice)
  if (attr) root.setAttribute('data-theme', attr)
  else root.removeAttribute('data-theme')
}
