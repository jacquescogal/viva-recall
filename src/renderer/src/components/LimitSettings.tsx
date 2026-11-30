import { useState, type ReactNode } from 'react'
import { DAILY_LIMIT_MAX, type DailyLimits } from '@shared/types'
import { NumberField, parseWholeNumber } from './NumberField'
import { Panel } from './ui'

/** Why a daily limit field is refused. */
export const LIMIT_RANGE_ERROR = `Enter a whole number from 0 to ${DAILY_LIMIT_MAX}.`

/** How parent and subdeck limits combine, said the same way in Settings and in a deck's Study options. */
export const LIMITS_EXPLAINED =
  "Studying a deck counts its subdecks' cards against that deck's limits as well as their own. " +
  "Studying a subdeck on its own uses only the subdeck's limits, not its parent's."

/** A daily limit typed into a field: a whole number from 0 to DAILY_LIMIT_MAX, else null. */
export function parseDailyLimit(text: string): number | null {
  return parseWholeNumber(text, 0, DAILY_LIMIT_MAX)
}

/** One limit's number field, with its error shown (and tied to the field) while the value is refused. */
export function LimitField({
  label,
  text,
  onText,
  className,
  onCommit
}: {
  label: string
  text: string
  onText: (text: string) => void
  className?: string
  onCommit?: () => void
}) {
  return (
    <div className={className}>
      <NumberField
        label={label}
        text={text}
        onText={onText}
        min={0}
        max={DAILY_LIMIT_MAX}
        error={parseDailyLimit(text) === null ? LIMIT_RANGE_ERROR : null}
        onCommit={onCommit}
      />
    </div>
  )
}

/**
 * Settings' Daily limits panel: the default new-card and review limits for every deck without its own. `onChange` gets
 * the limits as typed, or null while a field holds something that can't be saved; `onCommit` is called when a field is
 * left or Enter is pressed in it, which is when Settings saves. `status` (the section's "Saved" line) goes by its title.
 */
export function LimitSettings({
  value,
  onChange,
  onCommit,
  status
}: {
  value: DailyLimits
  onChange: (limits: DailyLimits | null) => void
  onCommit?: () => void
  status?: ReactNode
}) {
  const [text, setText] = useState({ newPerDay: String(value.newPerDay), reviewsPerDay: String(value.reviewsPerDay) })
  const update = (key: keyof DailyLimits) => (t: string) => {
    const next = { ...text, [key]: t }
    setText(next)
    const newPerDay = parseDailyLimit(next.newPerDay)
    const reviewsPerDay = parseDailyLimit(next.reviewsPerDay)
    onChange(newPerDay === null || reviewsPerDay === null ? null : { newPerDay, reviewsPerDay })
  }
  return (
    <Panel title="Daily limits" actions={status}>
      <p className="small muted">
        How many new cards and reviews each deck puts into a day&apos;s study. These apply to every deck without its own limits;
        set a deck&apos;s own under Study options in the Library.
      </p>
      <div className="limit-settings">
        <LimitField label="New cards per day" text={text.newPerDay} onText={update('newPerDay')} onCommit={onCommit} />
        <LimitField label="Reviews per day" text={text.reviewsPerDay} onText={update('reviewsPerDay')} onCommit={onCommit} />
      </div>
      <p className="small muted">{LIMITS_EXPLAINED} Studying ahead and exams are never limited.</p>
    </Panel>
  )
}
