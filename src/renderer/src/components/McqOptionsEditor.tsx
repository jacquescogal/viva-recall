import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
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
import { isHeldEnter, keyAction, nothingFocused } from './keyboard'
import { ErrorNotice, ModelCallNote, useAction } from './ui'

/** Beside Generate: what it asks for, and what it costs. */
export const GENERATE_COST_NOTE = 'Generate asks the check generator to suggest options for the empty rows (one model call).'
/** Added to the note while Generate is unavailable for want of a question or an empty row. */
export const GENERATE_NEEDS = 'Write a question and leave a row empty to use it.'

export type McqOptionsEditorHandle = { focus: (index: number) => void }

/**
 * The option list of a multiple-choice card: the Answer row on top (the correct option), then the
 * wrong options with remove buttons, plus Add option and Generate (fills the empty rows with the
 * generator agent). Enter moves through the rows (see `enterInOption`); `onSubmit`, when given, is
 * called when Enter should submit the card. While Generate is busy the screen is told through
 * `onBusyChange` so it can lock its question and submit; an unclear-question decline offers
 * "Fix with assistant" through `onFixQuestion`, which reads "Close assistant" (and closes it) while the chat is open.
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
    /** Opens the question rework chat for an unclear-question decline; `opener` is the "Fix with assistant" button. */
    onFixQuestion?: (context: QuestionReworkContext, opener: HTMLElement) => void
    /** True while that chat is open: the button then reads "Close assistant" and calls `onCloseFix`. */
    fixing?: boolean
    /** Closes the question rework chat. */
    onCloseFix?: () => void
  }
>(function McqOptionsEditor({ question, draft, onChange, valid, onSubmit, onBusyChange, onFixQuestion, fixing, onCloseFix }, ref) {
  const inputs = useRef(new Map<number, HTMLInputElement>())
  const generateRef = useRef<HTMLButtonElement>(null)
  const fixRef = useRef<HTMLButtonElement>(null)
  // Set when Generate is pressed: the ids of the rows it may fill, so focus can follow the result.
  const generating = useRef<number[] | null>(null)
  const [focusId, setFocusId] = useState<number | null>(null)
  const costId = useId()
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
    generating.current = draft.options.filter((o) => !o.text.trim()).map((o) => o.id)
    const result = await call('mcq:generateOptions', sent)
    const next = applyGeneratedIfCurrent(sent, latestQuestion.current, latest.current, result)
    if (next && mounted.current) onChange(next)
  })
  const busy = generate.busy

  useEffect(() => {
    busyChanged.current?.(busy)
  }, [busy])
  // Generate disabled the rows and itself: once it ends, if focus was lost (or is still on Generate), put it on
  // the first row it filled, else on "Fix with assistant" or Generate (a failure).
  useEffect(() => {
    const empty = generating.current
    if (busy || !empty) return
    generating.current = null
    if (!nothingFocused() && document.activeElement !== generateRef.current) return
    const filled = latest.current.options.find((o) => empty.includes(o.id) && o.text.trim())
    const el = (filled && inputs.current.get(filled.id)) || fixRef.current || generateRef.current
    if (el && !el.disabled) el.focus()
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

  // The removed row's Remove goes with it: focus the row that takes its place, or the previous one if it was last.
  const remove = (i: number) => {
    if (!canRemove(draft, i) || busy) return
    const next = draft.options[i + 1] ?? draft.options[i - 1]
    if (next) setFocusId(next.id)
    edit(removeOption(draft, i))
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
              {i > 0 ? (
                <button type="button" className="btn small" aria-label={`Remove wrong option ${i}`} disabled={busy || !canRemove(draft, i)} onClick={() => remove(i)}>
                  Remove
                </button>
              ) : (
                // The answer can't be removed: an invisible stand-in keeps its field as wide as the option rows'.
                <button type="button" className="btn small mcq-remove-spacer" tabIndex={-1} aria-hidden="true">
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
          ref={generateRef}
          type="button"
          className="btn small"
          disabled={busy || !request}
          aria-describedby={costId}
          onClick={() => generate.run()}
        >
          {busy ? 'Generating…' : 'Generate'}
        </button>
        <ModelCallNote id={costId}>
          {GENERATE_COST_NOTE}
          {!request && !busy && ` ${GENERATE_NEEDS}`}
        </ModelCallNote>
      </div>
      {unclear !== null && onFixQuestion ? (
        <div className="notice bad spread">
          <span>{(generate.error as Error).message}</span>
          <button
            ref={fixRef}
            type="button"
            className="btn primary small"
            aria-expanded={!!fixing}
            onClick={(e) => (fixing ? onCloseFix?.() : onFixQuestion(reworkContext(question, draft, unclear), e.currentTarget))}
          >
            {fixing ? 'Close assistant' : 'Fix with assistant'}
          </button>
        </div>
      ) : (
        <ErrorNotice error={generate.error} />
      )}
    </div>
  )
})

/** What a card still needs, shown next to a disabled submit button. */
export function McqHint({ errors, id }: { errors: string[]; id?: string }) {
  if (!errors.length) return null
  return (
    <span id={id} className="small muted mcq-hint">
      {errors.join(' · ')}
    </span>
  )
}
