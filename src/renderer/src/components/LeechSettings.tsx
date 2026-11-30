import { useId, useState, type ReactNode } from 'react'
import { DEFAULT_LEECH, LEECH_THRESHOLD_MAX, LEECH_THRESHOLD_MIN, type LeechSettings as Leech } from '@shared/leech'
import { NumberField, parseWholeNumber } from './NumberField'
import { Panel } from './ui'

/** Why the leech threshold field is refused. */
export const LEECH_RANGE_ERROR = `Enter a whole number from ${LEECH_THRESHOLD_MIN} to ${LEECH_THRESHOLD_MAX}.`

/** A leech threshold typed into the field: a whole number from LEECH_THRESHOLD_MIN to LEECH_THRESHOLD_MAX, else null. */
export function parseLeechThreshold(text: string): number | null {
  return parseWholeNumber(text, LEECH_THRESHOLD_MIN, LEECH_THRESHOLD_MAX)
}

/**
 * Settings' Leeches panel: the threshold (lapses that make a card a leech) and automatic suspension. `onChange` gets the
 * settings as typed, or null while the threshold field holds something that can't be saved; `onCommit` is called when
 * the field is left or Enter is pressed in it, and when the checkbox changes, which is when Settings saves.
 */
export function LeechSettings({
  value,
  onChange,
  onCommit,
  status
}: {
  value: Leech | undefined
  onChange: (leech: Leech | null) => void
  onCommit?: () => void
  /** The section's "Saved" line, by its title. */
  status?: ReactNode
}) {
  const saved = value ?? DEFAULT_LEECH
  const [text, setText] = useState(String(saved.threshold))
  const [autoSuspend, setAutoSuspend] = useState(saved.autoSuspend)
  const hintId = useId()
  const bad = parseLeechThreshold(text) === null
  const report = (t: string, auto: boolean) => {
    const threshold = parseLeechThreshold(t)
    onChange(threshold === null ? null : { threshold, autoSuspend: auto })
  }
  return (
    <Panel title="Leeches" actions={status}>
      <p className="small muted">
        A card you keep forgetting after you have learned it is a leech: it is usually worded badly. Leeches are marked in the Library and
        on their card page, where the assistant can help you fix them.
      </p>
      <div className="leech-settings">
        <div>
          <NumberField
            label="Leech threshold"
            text={text}
            onText={(t) => {
              setText(t)
              report(t, autoSuspend)
            }}
            min={LEECH_THRESHOLD_MIN}
            max={LEECH_THRESHOLD_MAX}
            error={bad ? LEECH_RANGE_ERROR : null}
            describedBy={hintId}
            onCommit={onCommit}
          />
          <span id={hintId} className="small muted">
            Times a card is forgotten after being learned.
          </span>
        </div>
        <label className="inline">
          <input
            type="checkbox"
            checked={autoSuspend}
            onChange={(e) => {
              setAutoSuspend(e.target.checked)
              report(text, e.target.checked)
              onCommit?.()
            }}
          />
          Suspend leeches automatically
        </label>
      </div>
      <p className="small muted">
        A new threshold applies from now on: cards already at or past it are marked as leeches straight away, but changing it never
        suspends cards in bulk. Automatic suspension only takes a card out of study when a rating brings it to the threshold.
      </p>
    </Panel>
  )
}
