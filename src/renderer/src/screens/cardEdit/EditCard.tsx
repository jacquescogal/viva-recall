import { useRef, useState } from 'react'
import { IMAGE_ANSWER_REASON } from '@shared/types'
import { call } from '../../api'
import { ImageTools, useImageInsert } from '../../components/ImageInsert'
import { isHeldEnter, keyAction } from '../../components/keyboard'
import { Segmented } from '../../components/Segmented'
import { ErrorNotice, Panel, useAction } from '../../components/ui'
import { SCHEDULE_CHOICES, type CardData } from './common'

/** The Edit card tab of a free-text card: its own question and answer. */
export function EditCard({ card, hasSchedule, onSaved }: { card: CardData; hasSchedule: boolean; onSaved: () => void }) {
  const [q, setQ] = useState(card.question)
  const [a, setA] = useState(card.answer)
  const [keep, setKeep] = useState(true)
  const save = useAction(async () => {
    await call('cards:editText', card.id, q, a, keep)
    onSaved()
  })
  const changed = q !== card.question || a !== card.answer
  // A ready card the learner marks themselves is saved with no model call (an image-only answer's card is regenerated
  // once its answer has text again, and a queued, generating or failed one is queued as before).
  const selfMarked = card.status === 'ready' && card.manual_marking && card.status_reason !== IMAGE_ANSWER_REASON
  const qRef = useRef<HTMLTextAreaElement>(null)
  const aRef = useRef<HTMLTextAreaElement>(null)
  // The Write cards keys: Enter in Question goes to Answer, Enter in Answer saves; Shift+Enter is a new line.
  const onQuestionKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (q.trim()) aRef.current?.focus()
  }
  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!a.trim()) return
    if (!q.trim()) qRef.current?.focus()
    else if (changed && !save.busy && !images.busy) save.run()
  }
  const images = useImageInsert([
    { key: 'question', label: 'Question', ref: qRef, value: q, set: setQ },
    { key: 'answer', label: 'Answer', ref: aRef, value: a, set: setA }
  ])
  return (
    <Panel>
      <div className="col">
        <label>
          Question
          <textarea ref={qRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onQuestionKey} {...images.bind('question')} />
        </label>
        <label>
          Answer
          <textarea ref={aRef} value={a} onChange={(e) => setA(e.target.value)} onKeyDown={onAnswerKey} {...images.bind('answer')} />
        </label>
        <ImageTools images={images} />
        {hasSchedule && (
          <div>
            <Segmented name="edit-schedule" label="Schedule" value={keep ? 'keep' : 'reset'} options={SCHEDULE_CHOICES} onChange={(v) => setKeep(v === 'keep')} />
          </div>
        )}
        <p className="small muted">
          {selfMarked
            ? 'You mark this card yourself, so saving makes no model call. New checks are written if you turn manual marking off.'
            : 'Saving regenerates the checks as a new version.'}
        </p>
        <ErrorNotice error={save.error} />
        <div className="row">
          {/* Held (still focusable) while an image is being added, so the save can't miss it. */}
          <button className="btn primary" disabled={!changed || save.busy} aria-disabled={images.busy || undefined} onClick={() => !images.busy && save.run()}>
            {selfMarked ? 'Save' : 'Save and regenerate'}
          </button>
        </div>
      </div>
    </Panel>
  )
}
