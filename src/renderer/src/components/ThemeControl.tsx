import { useEffect, useRef, useState } from 'react'
import { call } from '../api'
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
 * Light / Dark / System segmented control for the Settings page. Native radios
 * give Tab entry, arrow-key selection and the checked state to assistive tech.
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
      <div className="theme-options" role="radiogroup" aria-label="Theme">
        {THEME_CHOICES.map(({ value, label }) => (
          <label key={value} className={choice === value ? 'checked' : ''}>
            <input
              type="radio"
              name="theme"
              value={value}
              checked={choice === value}
              onChange={() => pick(value)}
              // Arrow keys belong to the radio group here, not to screen-level shortcuts.
              onKeyDown={(e) => e.key.startsWith('Arrow') && e.stopPropagation()}
            />
            {label}
          </label>
        ))}
      </div>
    </div>
  )
}
