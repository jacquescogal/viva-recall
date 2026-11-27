import type { ReactNode } from 'react'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  disabled?: boolean
}

interface Props<T extends string> {
  /** Shared input name: makes the group one Tab stop with arrow-key selection. */
  name: string
  /** Accessible name of the group. */
  label: string
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
  /** Disables every option. */
  disabled?: boolean
  /** Stack the options vertically, for long labels. */
  stacked?: boolean
  className?: string
  /** Id of an element that describes the group (read with it). */
  describedBy?: string
}

/**
 * The app's radio group: options joined in one bar, the selected one filled with the accent.
 * Each option is a native radio (invisible, covering the whole segment), so Tab enters the group once,
 * arrow keys and Space select, disabled options are skipped and assistive tech sees a radio group.
 */
export function Segmented<T extends string>({ name, label, value, options, onChange, disabled, stacked, className, describedBy }: Props<T>) {
  const classes = ['segmented', stacked ? 'stacked' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <div className={classes} role="radiogroup" aria-label={label} aria-describedby={describedBy}>
      {options.map((o) => {
        const checked = o.value === value
        const off = disabled || o.disabled
        return (
          <label key={o.value} className={['segment', checked ? 'checked' : '', off ? 'disabled' : ''].filter(Boolean).join(' ')}>
            <input
              type="radio"
              className="segment-input"
              name={name}
              value={o.value}
              checked={checked}
              disabled={off}
              onChange={() => onChange(o.value)}
              // Arrow keys belong to the radio group here, not to screen-level shortcuts.
              onKeyDown={(e) => e.key.startsWith('Arrow') && e.stopPropagation()}
            />
            <span>{o.label}</span>
          </label>
        )
      })}
    </div>
  )
}
