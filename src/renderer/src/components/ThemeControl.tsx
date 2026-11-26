import { useEffect, useRef, useState } from 'react'
import { call } from '../api'
import { applyThemeChoice, DARK_QUERY, loadThemeChoice, saveThemeChoice, systemHint, THEME_CHOICES, type ThemeChoice } from '../theme'

const storage = (): Storage | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/** Mirrors the choice to the main process, which uses it for the next window's native background. */
const mirror = (choice: ThemeChoice) => void call('appearance:setTheme', choice).catch(() => undefined)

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
 * The saved choice was already applied before first paint by public/theme-init.js; it is
 * also mirrored to the main process for the native window background.
 */
export function ThemeControl() {
  const [choice, setChoice] = useState<ThemeChoice>(() => loadThemeChoice(storage()))
  const osDark = useOsPrefersDark()
  // Mirror the saved choice once per mount, so a choice saved before the main process kept a copy (or under its
  // older settings key) still reaches it. The empty dependency list is intentional: later changes are mirrored by
  // pick(), not here. The ref keeps it to one send even when StrictMode runs mount effects twice.
  const mirroredOnMount = useRef(false)
  useEffect(() => {
    if (mirroredOnMount.current) return
    mirroredOnMount.current = true
    mirror(choice)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only by design: pick() mirrors later changes
  }, [])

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
      {choice === 'system' && <p className="small muted theme-hint">{systemHint(osDark)}</p>}
    </div>
  )
}
