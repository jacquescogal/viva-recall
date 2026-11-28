import { useId } from 'react'

/**
 * A Write cards option kept for the next cards: a labelled checkbox whose state the screen holds (like Tags), so it
 * stays as set after Submit and across card types until the user changes it. Sits in `.write-sticky-options`, beside
 * Tags; each further sticky option is one more of these in that row. An optional `description` (e.g. what it costs)
 * is shown after it and read with the checkbox (aria-describedby).
 */
export function StickyOption({
  label,
  checked,
  onChange,
  disabled,
  description
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
  disabled?: boolean
  description?: string
}) {
  const descId = useId()
  return (
    <>
      <label className="inline sticky-option">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-describedby={description ? descId : undefined} />
        {label}
      </label>
      {description && (
        <span id={descId} className="small muted sticky-option-description">
          {description}
        </span>
      )}
    </>
  )
}
