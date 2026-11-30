import { useId } from 'react'

/** A whole number typed into a field, from `min` to `max`; else null (empty, a fraction, out of range). */
export function parseWholeNumber(text: string, min: number, max: number): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= min && n <= max ? n : null
}

/**
 * A whole-number field: a visible label, or with `hideLabel` an accessible name only (for a field whose row already
 * says what it is). While `error` is set it is shown after the field and tied to it, and the field is marked invalid.
 */
export function NumberField({
  label,
  hideLabel,
  text,
  onText,
  min,
  max,
  error,
  describedBy,
  className,
  onCommit
}: {
  label: string
  hideLabel?: boolean
  text: string
  onText: (text: string) => void
  min: number
  max: number
  error: string | null
  /** Ids of other text that describes the field (a hint), tied to it along with the error. */
  describedBy?: string
  /** On the input, beside `number-field` (the one width every number field has). */
  className?: string
  /** Called when the value is done with, on leaving the field or Enter (Settings saves then, not on every keystroke). */
  onCommit?: () => void
}) {
  const errorId = useId()
  const input = (
    <input
      className={className ? `number-field ${className}` : 'number-field'}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      value={text}
      aria-label={hideLabel ? label : undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={[error ? errorId : null, describedBy].filter(Boolean).join(' ') || undefined}
      onChange={(e) => onText(e.target.value)}
      onBlur={onCommit}
      onKeyDown={
        onCommit &&
        ((e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          onCommit()
        })
      }
    />
  )
  return (
    <>
      {hideLabel ? (
        input
      ) : (
        <label>
          {label}
          {input}
        </label>
      )}
      {error && (
        <span id={errorId} className="small limit-error">
          {error}
        </span>
      )}
    </>
  )
}
