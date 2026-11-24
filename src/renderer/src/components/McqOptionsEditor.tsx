import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { addOption, canAdd, canRemove, chooseCorrect, enterInOption, removeOption, setOptionText, type McqDraft } from '../mcqDraft'
import { isHeldEnter, keyAction } from './keyboard'

export type McqOptionsEditorHandle = { focus: (index: number) => void }

/**
 * The option list of a multiple-choice card: one row per option with a radio for the correct one,
 * its text and a remove button, plus an add button. Enter moves through the options (see
 * `enterInOption`); `onSubmit`, when given, is called when Enter should submit the card.
 */
export const McqOptionsEditor = forwardRef<
  McqOptionsEditorHandle,
  { draft: McqDraft; onChange: (d: McqDraft) => void; valid: boolean; onSubmit?: () => void; name: string }
>(function McqOptionsEditor({ draft, onChange, valid, onSubmit, name }, ref) {
  const inputs = useRef(new Map<number, HTMLInputElement>())
  const [focusId, setFocusId] = useState<number | null>(null)

  const focusIndex = (i: number) => {
    const o = draft.options[i]
    if (o) inputs.current.get(o.id)?.focus()
  }
  useImperativeHandle(ref, () => ({ focus: focusIndex }))

  // Focus a row once it has rendered (after Add option or Enter on the last option).
  useEffect(() => {
    if (focusId === null) return
    inputs.current.get(focusId)?.focus()
    setFocusId(null)
  }, [focusId, draft])

  const add = () => {
    if (!canAdd(draft)) return
    setFocusId(draft.nextId)
    onChange(addOption(draft))
  }

  const onKey = (i: number) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return
    // Enter in a single-line input would submit the form natively; route it through the rule instead.
    e.preventDefault()
    if (isHeldEnter(e) || keyAction(e) !== 'enter') return
    const a = enterInOption(draft, i, valid)
    if (a === 'add') add()
    else if (a === 'submit') onSubmit?.()
    else if (a !== 'none') focusIndex(a.focus)
  }

  return (
    <div className="field">
      <span className="field-label">Options (choose the correct one)</span>
      <div className="mcq-options" role="radiogroup" aria-label="Correct option">
        {draft.options.map((o, i) => (
          <div key={o.id} className={`mcq-option${draft.correct === o.id ? ' correct' : ''}`}>
            <input
              type="radio"
              name={name}
              aria-label={`Option ${i + 1} is correct`}
              checked={draft.correct === o.id}
              onChange={() => onChange(chooseCorrect(draft, i))}
            />
            <input
              className="grow"
              ref={(el) => {
                if (el) inputs.current.set(o.id, el)
                else inputs.current.delete(o.id)
              }}
              value={o.text}
              placeholder={`Option ${i + 1}`}
              aria-label={`Option ${i + 1}`}
              onChange={(e) => onChange(setOptionText(draft, i, e.target.value))}
              onKeyDown={onKey(i)}
            />
            <button type="button" className="btn small" aria-label={`Remove option ${i + 1}`} disabled={!canRemove(draft)} onClick={() => onChange(removeOption(draft, i))}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <div>
        <button type="button" className="btn small" disabled={!canAdd(draft)} onClick={add}>
          + Option
        </button>
      </div>
    </div>
  )
})

/** The rules a draft breaks, shown next to a disabled submit button. */
export function McqHint({ errors }: { errors: string[] }) {
  if (!errors.length) return null
  return <span className="small muted mcq-hint">{errors.join(' · ')}</span>
}
