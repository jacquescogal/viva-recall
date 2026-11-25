import { useEffect, useState } from 'react'
import { applyThemeChoice, DARK_QUERY, loadThemeChoice, resolveTheme, saveThemeChoice, THEME_CHOICES, type ThemeChoice } from '../theme'

const storage = (): Storage | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/** Tracks whether the OS currently prefers dark colours. */
function useOsPrefersDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia(DARK_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(DARK_QUERY)
    const fn = () => setDark(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  return dark
}

/**
 * Light / Dark / System segmented control for the sidebar bottom. Native radios
 * give Tab entry, arrow-key selection and the checked state to assistive tech.
 * The saved choice was already applied before first paint by public/theme-init.js.
 */
export function ThemeControl() {
  const [choice, setChoice] = useState<ThemeChoice>(() => loadThemeChoice(storage()))
  const osDark = useOsPrefersDark()

  const pick = (next: ThemeChoice) => {
    setChoice(next)
    applyThemeChoice(document.documentElement, next)
    saveThemeChoice(storage(), next)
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
      {choice === 'system' && <p className="small muted theme-hint">Following OS: {resolveTheme('system', osDark)}</p>}
    </div>
  )
}
