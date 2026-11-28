/**
 * A Write cards option kept for the next cards: a labelled checkbox whose state the screen holds (like Tags), so it
 * stays as set after Submit and across card types until the user changes it. Sits in `.write-sticky-options`, beside
 * Tags; each further sticky option is one more of these in that row.
 */
export function StickyOption({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className="inline sticky-option">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
