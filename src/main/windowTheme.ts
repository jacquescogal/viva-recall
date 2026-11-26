/**
 * The native window background for the user's theme choice. The renderer keeps the choice in localStorage (read
 * before first paint by theme-init.js) and mirrors it here over `appearance:setTheme`, so the main process can
 * create the next window with a matching background and no white flash. Pure: the OS scheme is passed in.
 */

export type WindowTheme = 'light' | 'dark' | 'system'

/** Settings key holding the mirrored choice. */
export const WINDOW_THEME_SETTING = 'theme'

/** The page background (`--bg` in the renderer's styles.css) for each palette; windowTheme.test.ts keeps them in step. */
export const WINDOW_BACKGROUNDS = { light: '#f7f7f5', dark: '#15171a' } as const

/** A stored value as a choice; anything missing or unrecognised is System. */
export function parseWindowTheme(raw: unknown): WindowTheme {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system'
}

/** The background colour for a choice: System follows the OS colour scheme. */
export function windowBackground(choice: WindowTheme, osPrefersDark: boolean): string {
  const dark = choice === 'dark' || (choice === 'system' && osPrefersDark)
  return dark ? WINDOW_BACKGROUNDS.dark : WINDOW_BACKGROUNDS.light
}
