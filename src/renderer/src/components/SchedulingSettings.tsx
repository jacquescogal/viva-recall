import { useId, useState, type ReactNode } from 'react'
import { MAX_INTERVAL_MAX, MAX_INTERVAL_MIN, RETENTION_MAX, RETENTION_MIN, type FsrsSettings } from '@shared/types'
import { NumberField, parseWholeNumber } from './NumberField'
import { Panel } from './ui'
import { WorkloadLine } from './WorkloadEstimate'

/** Desired retention bounds as whole percents (70–97). */
export const RETENTION_PCT_MIN = Math.round(RETENTION_MIN * 100)
export const RETENTION_PCT_MAX = Math.round(RETENTION_MAX * 100)

/** Why a desired retention field is refused. */
export const RETENTION_RANGE_ERROR = `Enter a whole number from ${RETENTION_PCT_MIN} to ${RETENTION_PCT_MAX}.`
/** Why a maximum interval field is refused. */
export const MAX_INTERVAL_ERROR = `Enter a whole number of days from ${MAX_INTERVAL_MIN} to ${MAX_INTERVAL_MAX}.`

/** When scheduling changes take effect, said the same way in Settings and in a deck's Study options. */
export const FUTURE_ONLY = "Changes apply from each card's next review; due dates already set stay as they are."

/** The workload estimate's selection in Settings: every active deck. */
const NO_DECKS: string[] = []

/** A stored retention (0.85) as the whole percent the fields show ("85"). */
export const retentionPct = (r: number) => String(Math.round(r * 100))

/** A desired retention typed as a percent: the fraction (85 → 0.85), or null outside 70–97 or not a whole number. */
export function parseRetentionPct(text: string): number | null {
  const n = parseWholeNumber(text, RETENTION_PCT_MIN, RETENTION_PCT_MAX)
  return n === null ? null : n / 100
}

/**
 * Settings' Scheduling section: desired retention, maximum interval and fuzz. `onChange` gets the settings as typed, or
 * null and the reason while a field holds something that can't be saved; `onCommit` is called when a number field is
 * left or Enter is pressed in it, and when Fuzz is ticked, which is when Settings saves. Under the retention field, the
 * workload estimate for every active deck follows a valid typed value; bump `refreshKey` after a save to fetch it again.
 */
export function SchedulingSettings({
  value,
  onChange,
  onCommit,
  status,
  refreshKey
}: {
  value: FsrsSettings
  onChange: (s: FsrsSettings | null, problem: string | null) => void
  onCommit?: () => void
  /** The section's "Saved" line, by its title. */
  status?: ReactNode
  refreshKey?: number
}) {
  const estimateId = useId()
  const [text, setText] = useState({ retention: retentionPct(value.desiredRetention), interval: String(value.maximumInterval) })
  const [fuzz, setFuzz] = useState(value.enableFuzz)
  const update = (next: { retention: string; interval: string }, enableFuzz: boolean) => {
    setText(next)
    setFuzz(enableFuzz)
    const desiredRetention = parseRetentionPct(next.retention)
    const maximumInterval = parseWholeNumber(next.interval, MAX_INTERVAL_MIN, MAX_INTERVAL_MAX)
    if (desiredRetention === null) onChange(null, `Desired retention: ${RETENTION_RANGE_ERROR}`)
    else if (maximumInterval === null) onChange(null, `Maximum interval: ${MAX_INTERVAL_ERROR}`)
    else onChange({ desiredRetention, maximumInterval, enableFuzz }, null)
  }
  const badRetention = parseRetentionPct(text.retention) === null
  const badInterval = parseWholeNumber(text.interval, MAX_INTERVAL_MIN, MAX_INTERVAL_MAX) === null
  return (
    <Panel title="Scheduling" actions={status}>
      <div className="scheduling-settings">
        <div className="scheduling-retention">
          <NumberField
            label="Desired retention (%)"
            text={text.retention}
            onText={(retention) => update({ ...text, retention }, fuzz)}
            min={RETENTION_PCT_MIN}
            max={RETENTION_PCT_MAX}
            error={badRetention ? RETENTION_RANGE_ERROR : null}
            describedBy={estimateId}
            onCommit={onCommit}
          />
          <p className="small muted">
            How likely you are to still remember a card when it comes due. Higher means you remember more but review more
            often; lower means fewer reviews but more forgetting. A deck can have its own under Study options in the Library.
          </p>
          <WorkloadLine id={estimateId} deckIds={NO_DECKS} retention={parseRetentionPct(text.retention) ?? value.desiredRetention} refreshKey={refreshKey} />
        </div>
        <div className="scheduling-interval">
          <NumberField
            label="Maximum interval (days)"
            text={text.interval}
            onText={(interval) => update({ ...text, interval }, fuzz)}
            min={MAX_INTERVAL_MIN}
            max={MAX_INTERVAL_MAX}
            error={badInterval ? MAX_INTERVAL_ERROR : null}
            onCommit={onCommit}
          />
          <p className="small muted">The longest gap any review can give a card before it comes due again.</p>
        </div>
        <div>
          <label className="inline">
            <input
              type="checkbox"
              checked={fuzz}
              onChange={(e) => {
                update(text, e.target.checked)
                onCommit?.()
              }}
            />
            Fuzz due dates
          </label>
          <p className="small muted">
            Moves due dates of 3 days or more a little either way, so cards learned together don&apos;t all come due on the same day.
          </p>
        </div>
      </div>
      <p className="small muted">{FUTURE_ONLY}</p>
    </Panel>
  )
}
