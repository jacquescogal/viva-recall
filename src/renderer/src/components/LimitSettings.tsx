import { useId, useState } from 'react'
import { DAILY_LIMIT_MAX, type DailyLimits } from '@shared/types'
import { Panel } from './ui'

/** Why a daily limit field is refused. */
export const LIMIT_RANGE_ERROR = `Enter a whole number from 0 to ${DAILY_LIMIT_MAX}.`

/** How parent and subdeck limits combine, said the same way in Settings and in a deck's Study options. */
export const LIMITS_EXPLAINED =
  "Studying a deck counts its subdecks' cards against that deck's limits as well as their own. " +
  "Studying a subdeck on its own uses only the subdeck's limits, not its parent's."

/** A daily limit typed into a field: a whole number from 0 to DAILY_LIMIT_MAX, else null. */
export function parseDailyLimit(text: string): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n <= DAILY_LIMIT_MAX ? n : null
}

/** One limit's number field, with its error shown (and tied to the field) while the value is refused. */
export function LimitField({
  label,
  text,
  onText,
  className
}: {
  label: string
  text: string
  onText: (text: string) => void
  className?: string
}) {
  const errorId = useId()
  const bad = parseDailyLimit(text) === null
  return (
    <div className={className}>
      <label>
        {label}
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={DAILY_LIMIT_MAX}
          step={1}
          value={text}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errorId : undefined}
          onChange={(e) => onText(e.target.value)}
        />
      </label>
      {bad && (
        <span id={errorId} className="small limit-error">
          {LIMIT_RANGE_ERROR}
        </span>
      )}
    </div>
  )
}

/**
 * Settings' Daily limits panel: the default new-card and review limits for every deck without its own. Saved with
 * Save settings; `onChange` gets the limits, or null while a field holds something that can't be saved.
 */
export function LimitSettings({ value, onChange }: { value: DailyLimits; onChange: (limits: DailyLimits | null) => void }) {
  const [text, setText] = useState({ newPerDay: String(value.newPerDay), reviewsPerDay: String(value.reviewsPerDay) })
  const update = (key: keyof DailyLimits) => (t: string) => {
    const next = { ...text, [key]: t }
    setText(next)
    const newPerDay = parseDailyLimit(next.newPerDay)
    const reviewsPerDay = parseDailyLimit(next.reviewsPerDay)
    onChange(newPerDay === null || reviewsPerDay === null ? null : { newPerDay, reviewsPerDay })
  }
  return (
    <Panel title="Daily limits">
      <p className="muted">
        How many new cards and reviews each deck puts into a day&apos;s study. These apply to every deck without its own limits;
        set a deck&apos;s own under Study options in the Library.
      </p>
      <div className="grid2 limit-settings">
        <LimitField label="New cards per day" text={text.newPerDay} onText={update('newPerDay')} />
        <LimitField label="Reviews per day" text={text.reviewsPerDay} onText={update('reviewsPerDay')} />
      </div>
      <p className="small muted">{LIMITS_EXPLAINED} Studying ahead and exams are never limited.</p>
    </Panel>
  )
}
