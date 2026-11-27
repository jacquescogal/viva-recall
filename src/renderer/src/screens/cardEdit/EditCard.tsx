import { useRef, useState } from 'react'
import type { NoteDetail } from '@shared/types'
import { call } from '../../api'
import { ImageTools, useImageInsert } from '../../components/ImageInsert'
import { isHeldEnter, keyAction } from '../../components/keyboard'
import { Segmented } from '../../components/Segmented'
import { ErrorNotice, Panel, useAction } from '../../components/ui'
import { REVERSE_SCHEDULE_CHOICES, SCHEDULE_CHOICES, type CardData } from './common'

/**
 * The Edit card tab. A standalone card edits its own question and answer; a reverse card (`note` given) edits its
 * note's front and back, which saving writes to both cards.
 */
export function EditCard({
  card,
  note,
  hasSchedule,
  onSaved
}: {
  card: CardData
  /** The card's reverse note: the form edits its front and back. */
  note?: NoteDetail
  hasSchedule: boolean
  onSaved: () => void
}) {
  const initialQ = note ? note.fields.front : card.question
  const initialA = note ? note.fields.back : card.answer
  const [q, setQ] = useState(initialQ)
  const [a, setA] = useState(initialA)
  const [keep, setKeep] = useState(true)
  // A reverse note's save says both cards were updated, until the text is changed again.
  const [savedBoth, setSavedBoth] = useState(false)
  const save = useAction(async () => {
    if (note) {
      await call('cards:editNote', note.id, { front: q, back: a }, keep)
      setSavedBoth(true)
    } else await call('cards:editText', card.id, q, a, keep)
    onSaved()
  })
  const changed = q !== initialQ || a !== initialA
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
    else if (changed && !save.busy) save.run()
  }
  const edit = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    set(e.target.value)
    setSavedBoth(false)
  }
  const images = useImageInsert([
    { key: 'question', label: note ? 'Front' : 'Question', ref: qRef, value: q, set: (v) => (setQ(v), setSavedBoth(false)) },
    { key: 'answer', label: note ? 'Back' : 'Answer', ref: aRef, value: a, set: (v) => (setA(v), setSavedBoth(false)) }
  ])
  return (
    <Panel>
      <div className="col">
        <label>
          {note ? 'Front' : 'Question'}
          <textarea ref={qRef} value={q} onChange={edit(setQ)} onKeyDown={onQuestionKey} {...images.bind('question')} />
        </label>
        <label>
          {note ? 'Back' : 'Answer'}
          <textarea ref={aRef} value={a} onChange={edit(setA)} onKeyDown={onAnswerKey} {...images.bind('answer')} />
        </label>
        <ImageTools images={images} />
        {hasSchedule && (
          <div>
            <Segmented
              name="edit-schedule"
              label={note ? 'Schedule of both cards' : 'Schedule'}
              value={keep ? 'keep' : 'reset'}
              options={note ? REVERSE_SCHEDULE_CHOICES : SCHEDULE_CHOICES}
              onChange={(v) => setKeep(v === 'keep')}
            />
          </div>
        )}
        <p className="small muted">
          {note
            ? 'This card and its reverse share this front and back: saving updates both cards and regenerates their checks as new versions.'
            : 'Saving regenerates the checks as a new version.'}
        </p>
        <ErrorNotice error={save.error} />
        <div className="row">
          <button className="btn primary" disabled={!changed || save.busy} onClick={() => save.run()}>
            {note ? 'Save both cards' : 'Save and regenerate'}
          </button>
          <span className="small" role="status">
            {savedBoth ? 'Both cards were updated.' : ''}
          </span>
        </div>
      </div>
    </Panel>
  )
}
