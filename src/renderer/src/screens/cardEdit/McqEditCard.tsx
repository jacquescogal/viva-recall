import { useRef, useState } from 'react'
import type { QuestionReworkContext } from '@shared/types'
import { call } from '../../api'
import { ImageTools, useImageInsert } from '../../components/ImageInsert'
import { isHeldEnter, keyAction } from '../../components/keyboard'
import { McqHint, McqOptionsEditor, type McqOptionsEditorHandle } from '../../components/McqOptionsEditor'
import { ErrorNotice, Panel, useAction } from '../../components/ui'
import { draftChanged, draftErrors, draftFromMcq, newDraft, toInputs } from '../../mcqDraft'
import type { CardData } from './common'

/** The Options tab of a multiple-choice card: its question and options, saved keeping the schedule. */
export function McqEditCard({
  card,
  onSaved,
  onFixQuestion,
  onQuestionEdit,
  fixing,
  onCloseFix
}: {
  card: CardData
  onSaved: () => void
  /** The user typed in the question: the rework chat, opened for the old wording, closes. */
  onQuestionEdit: () => void
  /** Opens the question rework chat; `apply` puts the chosen question in this unsaved draft, `opener` is the button. */
  onFixQuestion: (context: QuestionReworkContext, apply: (question: string) => void, opener: HTMLElement) => void
  fixing: boolean
  /** Closes the question rework chat (its button reads "Close assistant" while open). */
  onCloseFix: () => void
}) {
  const [q, setQ] = useState(card.question)
  const [draft, setDraft] = useState(() => (card.mcq ? draftFromMcq(card.mcq) : newDraft()))
  // Generate is filling rows: the question and Save are locked so a late result can't land on a saved card.
  const [generating, setGenerating] = useState(false)
  const errors = draftErrors(q, draft)
  const changed = draftChanged(q, draft, card.question, card.mcq)
  const save = useAction(async () => {
    await call('cards:editMcq', card.id, q, toInputs(draft))
    onSaved()
  })
  const canSave = changed && errors.length === 0 && !save.busy && !generating
  const qRef = useRef<HTMLTextAreaElement>(null)
  const optionsRef = useRef<McqOptionsEditorHandle>(null)
  // The Write cards keys: Enter in Question goes to the first option; the option rows' Enter can save.
  const onQuestionKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (q.trim()) optionsRef.current?.focus(0)
  }
  const images = useImageInsert([
    {
      key: 'question',
      label: 'Question',
      ref: qRef,
      value: q,
      set: (v) => {
        setQ(v)
        onQuestionEdit()
      }
    }
  ])
  return (
    <Panel>
      <div className="col">
        <label>
          Question
          <textarea
            ref={qRef}
            value={q}
            disabled={generating}
            onKeyDown={onQuestionKey}
            {...images.bind('question')}
            onChange={(e) => {
              setQ(e.target.value)
              onQuestionEdit()
            }}
          />
        </label>
        <McqOptionsEditor
          ref={optionsRef}
          onSubmit={() => canSave && !images.busy && save.run()}
          question={q}
          draft={draft}
          onChange={setDraft}
          valid={errors.length === 0}
          onBusyChange={setGenerating}
          onFixQuestion={(context, opener) =>
            onFixQuestion(
              context,
              (question) => {
                setQ(question)
                qRef.current?.focus()
              },
              opener
            )
          }
          fixing={fixing}
          onCloseFix={onCloseFix}
        />
        <ImageTools images={images} />
        <ErrorNotice error={save.error} />
        <div className="row">
          {/* Held (still focusable) while an image is being added, so the save can't miss it. */}
          <button className="btn primary" disabled={!canSave} aria-disabled={images.busy || undefined} onClick={() => !images.busy && save.run()}>
            Save
          </button>
          {errors.length ? <McqHint errors={errors} /> : <span className="small muted">Saving keeps the schedule and review history.</span>}
        </div>
      </div>
    </Panel>
  )
}
