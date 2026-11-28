import { useEffect, useRef, useState, type Ref } from 'react'
import { joinSections, sectionsTooLongMessage, type PickedSource } from '@shared/sources'

const count = (n: number) => n.toLocaleString('en-US')

/**
 * A picked file's sections in From notes (card-authoring spec): a checkbox per section (none ticked at first),
 * Select all (mixed while some are ticked), a running count of the ticked text against `limit`, and Use selected,
 * which hands the ticked sections' text (file order, a blank line between) to `onUse`. Over the limit, or with nothing
 * ticked, Use selected is disabled. The count is measured as the Notes box measures it, so what fits here fits Generate.
 * Remount it (a new `key`) for a new file.
 */
export function SourceSections({
  source,
  limit,
  onUse,
  disabled = false,
  firstRef
}: {
  source: PickedSource
  limit: number
  /** Called with the ticked text, how many sections it holds, and the Use selected button. */
  onUse: (text: string, sections: number, trigger: Element) => void
  /** Use selected is unavailable (drafts are being generated). */
  disabled?: boolean
  /** Receives the first section's checkbox, where focus lands after a pick. */
  firstRef?: Ref<HTMLInputElement>
}) {
  const [ticked, setTicked] = useState<boolean[]>(() => source.sections.map(() => false))
  const allRef = useRef<HTMLInputElement>(null)
  const chosen = source.sections.filter((_, i) => ticked[i])
  const text = joinSections(chosen)
  const length = text.trim().length
  const all = chosen.length === source.sections.length
  const some = chosen.length > 0 && !all
  const over = length > limit

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = some
  }, [some])

  return (
    <fieldset className="source-sections col">
      <legend>Sections of {source.name}</legend>
      <label className="inline">
        <input ref={allRef} type="checkbox" checked={all} onChange={() => setTicked(source.sections.map(() => !all))} />
        Select all
      </label>
      <ul className="source-sections-list">
        {source.sections.map((s, i) => (
          <li key={i}>
            <label className="inline">
              <input
                ref={i === 0 ? firstRef : undefined}
                type="checkbox"
                checked={ticked[i]}
                onChange={(e) => {
                  const on = e.target.checked
                  setTicked((t) => t.map((x, j) => (j === i ? on : x)))
                }}
              />
              <span>
                {s.label} <span className="small muted">({count(s.text.length)} characters)</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="row">
        <button type="button" className="btn small" disabled={disabled || !chosen.length || over} onClick={(e) => onUse(text, chosen.length, e.currentTarget)}>
          Use selected
        </button>
        <span className={over ? 'small source-sections-over' : 'small muted'} aria-live="polite">
          {over ? sectionsTooLongMessage(length, limit) : `Selected: ${count(length)} of ${count(limit)} characters`}
        </span>
      </div>
    </fieldset>
  )
}
