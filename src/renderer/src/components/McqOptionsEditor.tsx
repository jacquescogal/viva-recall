import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { mcqUnclearReason } from '@shared/mcq'
import type { QuestionReworkContext } from '@shared/types'
import { call } from '../api'
import {
  addOption,
  applyGeneratedIfCurrent,
  canAdd,
  canRemove,
  enterInOption,
  generateRequest,
  removeOption,
  reworkContext,
  setOptionText,
  type McqDraft
} from '../mcqDraft'
import { isHeldEnter, keyAction } from './keyboard'
import { ErrorNotice, useAction } from './ui'

export type McqOptionsEditorHandle = { focus: (index: number) => void }

/**
 * The option list of a multiple-choice card: the Answer row on top (the correct option), then the
 * wrong options with remove buttons, plus Add option and Generate (fills the empty rows with the
 * generator agent). Enter moves through the rows (see `enterInOption`); `onSubmit`, when given, is
 * called when Enter should submit the card. While Generate is busy the screen is told through
 * `onBusyChange` so it can lock its question and submit; an unclear-question decline offers
 * "Fix with assistant" through `onFixQuestion`.
 */
export const McqOptionsEditor = forwardRef<
  McqOptionsEditorHandle,
  {
    question: string
    draft: McqDraft
    onChange: (d: McqDraft) => void
    valid: boolean
    onSubmit?: () => void
    /** Called when Generate starts or stops (and with false on unmount). */
    onBusyChange?: (busy: boolean) => void
    /** Opens the question rework chat for an unclear-question decline. */
    onFixQuestion?: (context: QuestionReworkContext) => void
    /** True while that chat is open. */
    fixing?: boolean
  }
>(function McqOptionsEditor({ question, draft, onChange, valid, onSubmit, onBusyChange, onFixQuestion, fixing }, ref) {
  const inputs = useRef(new Map<number, HTMLInputElement>())
  const [focusId, setFocusId] = useState<number | null>(null)
  const latest = useRef(draft)
  latest.current = draft
  const latestQuestion = useRef(question)
  latestQuestion.current = question
  const mounted = useRef(true)
  const busyChanged = useRef(onBusyChange)
  busyChanged.current = onBusyChange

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

  const request = generateRequest(question, draft)
  // Rows (and the screen's question and submit) are locked while generating; a result that no longer
  // fits the current draft (replaced, or its question changed) is dropped.
  const generate = useAction(async () => {
    const sent = request
    if (!sent) return
    const result = await call('mcq:generateOptions', sent)
    const next = applyGeneratedIfCurrent(sent, latestQuestion.current, latest.current, result)
    if (next && mounted.current) onChange(next)
  })
  const busy = generate.busy

  useEffect(() => {
    busyChanged.current?.(busy)
  }, [busy])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      busyChanged.current?.(false)
    }
  }, [])
  // A generation error is about the question it was asked for; editing the question clears it.
  useEffect(() => {
    if (generate.error) generate.setError(undefined)
  }, [question]) // eslint-disable-line react-hooks/exhaustive-deps
  const unclear = mcqUnclearReason(generate.error)

  const edit = (d: McqDraft) => {
    if (generate.error) generate.setError(undefined)
    onChange(d)
  }

  const add = () => {
    if (!canAdd(draft) || busy) return
    setFocusId(draft.nextId)
    edit(addOption(draft))
  }

  const onKey = (i: number) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return
    // Enter in a single-line input would submit the form natively; route it through the rule instead.
    e.preventDefault()
    if (busy || isHeldEnter(e) || keyAction(e) !== 'enter') return
    const a = enterInOption(draft, i, valid)
    if (a === 'add') add()
    else if (a === 'submit') onSubmit?.()
    else if (a !== 'none') focusIndex(a.focus)
  }

  return (
    <div className="field">
      <span className="field-label">Options (the answer goes on top; study shuffles them)</span>
      <div className="mcq-options">
        {draft.options.map((o, i) => {
          const label = i === 0 ? 'Answer' : `Wrong option ${i}`
          return (
            <div key={o.id} className={`mcq-option${i === 0 ? ' correct' : ''}`}>
              <span className="mcq-option-label small">{i === 0 ? 'Answer' : 'Option'}</span>
              <input
                className="grow"
                ref={(el) => {
                  if (el) inputs.current.set(o.id, el)
                  else inputs.current.delete(o.id)
                }}
                value={o.text}
                placeholder={i === 0 ? 'The correct answer' : `Wrong option ${i}`}
                aria-label={label}
                disabled={busy}
                onChange={(e) => edit(setOptionText(draft, i, e.target.value))}
                onKeyDown={onKey(i)}
              />
              {i > 0 && (
                <button type="button" className="btn small" aria-label={`Remove wrong option ${i}`} disabled={busy || !canRemove(draft, i)} onClick={() => edit(removeOption(draft, i))}>
                  Remove
                </button>
              )}
            </div>
          )
        })}
      </div>
      <div className="row">
        <button type="button" className="btn small" disabled={busy || !canAdd(draft)} onClick={add}>
          Add option
        </button>
        <button
          type="button"
          className="btn small"
          disabled={busy || !request}
          title={request ? 'Fill the empty rows with suggested options' : 'Write a question and leave a row empty to generate'}
          onClick={() => generate.run()}
        >
          {busy ? 'Generating…' : 'Generate'}
        </button>
      </div>
      {unclear !== null && onFixQuestion ? (
        <div className="notice bad spread">
          <span>{(generate.error as Error).message}</span>
          <button type="button" className="btn primary small" disabled={fixing} onClick={() => onFixQuestion(reworkContext(question, draft, unclear))}>
            {fixing ? 'Assistant open' : 'Fix with assistant'}
          </button>
        </div>
      ) : (
        <ErrorNotice error={generate.error} />
      )}
    </div>
  )
})

/** The rules a draft breaks, shown next to a disabled submit button. */
export function McqHint({ errors }: { errors: string[] }) {
  if (!errors.length) return null
  return <span className="small muted mcq-hint">{errors.join(' · ')}</span>
}
