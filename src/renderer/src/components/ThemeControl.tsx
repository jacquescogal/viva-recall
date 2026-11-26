import { useEffect, useRef, useState } from 'react'
import { call } from '../api'
import { Segmented } from './Segmented'
import { applyThemeChoice, loadThemeChoice, saveThemeChoice, THEME_CHOICES, type ThemeChoice } from '../theme'

const storage = (): Storage | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/** Mirrors the choice to the main process, which uses it for the next window's native background. */
const mirror = (choice: ThemeChoice) => void call('appearance:setTheme', choice).catch(() => undefined)

/**
 * Sends the saved choice to the main process once per window load, so a choice saved before the main process
 * kept a copy (or under its older settings key) still reaches it. Call it from the always-mounted app root:
 * the theme control itself only mounts on the Settings page. The ref keeps it to one send even when StrictMode
 * runs mount effects twice. Later changes are sent by the control's pick, not here.
 */
export function useMirrorSavedTheme(): void {
  const mirrored = useRef(false)
  useEffect(() => {
    if (mirrored.current) return
    mirrored.current = true
    mirror(loadThemeChoice(storage()))
  }, [])
}

/**
 * Light / Dark / System segmented control for the Settings page (the shared radio-group bar).
 * The saved choice was already applied before first paint by public/theme-init.js;
 * each pick is applied, saved and mirrored to the main process for the native window background.
 */
export function ThemeControl() {
  const [choice, setChoice] = useState<ThemeChoice>(() => loadThemeChoice(storage()))

  const pick = (next: ThemeChoice) => {
    setChoice(next)
    applyThemeChoice(document.documentElement, next)
    saveThemeChoice(storage(), next)
    mirror(next)
  }

  return (
    <div className="theme-control">
      <Segmented name="theme" label="Theme" value={choice} options={THEME_CHOICES} onChange={pick} />
    </div>
  )
}
