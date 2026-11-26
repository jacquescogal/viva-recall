import { useId, useState } from 'react'
import { useKey } from './keyboard'

/**
 * The popup and screen-reader text, e.g. "Card 3 of 12 · 10 left". "Left" is the cards not yet
 * finished, so it includes the current card until its outcome is recorded.
 */
export function progressText(current: number, done: number, total: number): string {
  return `Card ${current} of ${total} · ${Math.max(0, total - done)} left`
}

/**
 * A thin study-session progress bar. It fills by `done` (cards whose outcome is recorded) out of
 * `total`; hovering or focusing it shows the numbers in a small popup. It is focusable with Tab
 * but handles no keys and never takes focus itself, so the study keyboard flow is unchanged.
 */
export function SessionProgress({ done, current, total }: { done: number; current: number; total: number }) {
  const [open, setOpen] = useState(false)
  const tipId = useId()
  const text = progressText(current, done, total)
  // Escape hides the popup; nothing else on the Study screen uses it, so the event is left alone.
  useKey(open, (e) => {
    if (e.key === 'Escape') setOpen(false)
  })
  const pct = total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0
  return (
    <div
      className="session-progress"
      role="progressbar"
      aria-label="Session progress"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={text}
      aria-describedby={open ? tipId : undefined}
      tabIndex={0}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <div className="session-progress-track">
        <div className="session-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {open && (
        <div className="session-progress-tip" role="tooltip" id={tipId}>
          {text}
        </div>
      )}
    </div>
  )
}
