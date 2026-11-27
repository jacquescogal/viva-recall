import { useEffect, useRef, useState } from 'react'
import type { NoteDetail, NoteEditResult } from '@shared/types'
import { call } from '../../api'
import { clozeSummary } from '../../clozeDraft'
import { Dialog } from '../../components/Dialog'
import { ClozePreview, ImageTools, useImageInsert } from '../../components/ImageInsert'
import { isHeldEnter, keyAction } from '../../components/keyboard'
import { McqHint } from '../../components/McqOptionsEditor'
import { Segmented } from '../../components/Segmented'
import { ErrorNotice, Panel, useAction, useAsync } from '../../components/ui'
import { useGapShortcut } from '../../useGapShortcut'
import { SCHEDULE_CHOICES, type CardData } from './common'

const cardsWord = (n: number) => `${n} card${n === 1 ? '' : 's'}`
const gapList = (ords: number[]) => ords.map((n) => `gap ${n}`).join(', ')

/** What a cloze note save did, for the form's status line. */
export function clozeSavedMessage(r: Pick<NoteEditResult, 'added' | 'changed' | 'removed'>): string {
  const parts = [
    r.added.length && `${cardsWord(r.added.length)} added`,
    r.changed.length && `${cardsWord(r.changed.length)} updated`,
    r.removed.length && `${cardsWord(r.removed.length)} deleted`
  ].filter(Boolean)
  return parts.length ? `Saved: ${parts.join(', ')}.` : 'Saved.'
}

/** The passage and extra a save previewed. */
type Snapshot = { passage: string; extra: string }
/** A save's confirmation: what it previewed and the gap numbers saving that removes. */
type Pending = Snapshot & { removed: number[] }
const sameSnapshot = (a: Snapshot, b: Snapshot) => a.passage === b.passage && a.extra === b.extra

/**
 * The Edit card tab of a cloze card: its note's passage and extra. The gap shortcuts and the writing keys work as on
 * Write cards (Enter in Passage goes to Extra, Enter in Extra saves). While valid, the line beside Save says how many
 * cards the passage makes (from cards:previewCloze); a save that drops gap numbers asks first, in a dialog naming how
 * many cards would be deleted. Confirming saves the passage and extra that were previewed; a form changed since
 * then drops the confirmation.
 */
export function ClozeEditCard({
  card,
  note,
  hasSchedule,
  onSaved
}: {
  card: CardData
  note: NoteDetail
  hasSchedule: boolean
  onSaved: (result: NoteEditResult) => void
}) {
  const savedText = note.fields.text ?? ''
  const savedExtra = note.fields.extra ?? ''
  const [passage, setPassage] = useState(savedText)
  const [extra, setExtra] = useState(savedExtra)
  const [keep, setKeep] = useState(true)
  // While the confirmation is open: the passage and extra it was previewed for, and the gap numbers saving them removes.
  const [removing, setRemoving] = useState<Pending | null>(null)
  const [status, setStatus] = useState('')
  const pRef = useRef<HTMLTextAreaElement>(null)
  const xRef = useRef<HTMLTextAreaElement>(null)
  const gapKey = useGapShortcut(pRef, passage, setPassage)
  const summary = clozeSummary(passage)
  const preview = useAsync(
    async () => (summary.ok ? { passage, preview: await call('cards:previewCloze', passage, note.id) } : null),
    [passage, summary.ok, note.id, note.updated_at]
  )
  const fresh = preview.data?.passage === passage ? preview.data.preview : null
  const changed = passage.trim() !== savedText || extra.trim() !== savedExtra
  const canSave = summary.ok && changed

  // The form as it is now, for a save to see whether it changed while its preview was loading.
  const formNow = useRef<Snapshot>({ passage, extra })
  formNow.current = { passage, extra }

  // Saves exactly the passage and extra that were previewed, never the form's text at the time of saving.
  const commit = useAction(async (shown: Snapshot) => {
    const r = await call('cards:editCloze', note.id, shown.passage, shown.extra, keep)
    setRemoving(null)
    setPassage(r.note.fields.text ?? '')
    setExtra(r.note.fields.extra ?? '')
    setStatus(clozeSavedMessage(r))
    onSaved(r)
  })
  // A fresh preview at save time, so the confirmation counts exactly what this save removes. A form changed while
  // the preview was loading drops it: nothing is saved, and the next save previews the new text.
  const save = useAction(async () => {
    const shown = { passage, extra }
    const p = await call('cards:previewCloze', shown.passage, note.id)
    if (!sameSnapshot(formNow.current, shown)) return
    if (p.removed.length) setRemoving({ ...shown, removed: p.removed })
    else await commit.run(shown)
  })
  // The form changed after the confirmation's preview: drop it, so Confirm never saves text it didn't describe.
  useEffect(() => {
    if (removing && !commit.busy && !sameSnapshot(removing, { passage, extra })) setRemoving(null)
  }, [passage, extra, commit.busy]) // eslint-disable-line react-hooks/exhaustive-deps
  const trySave = () => {
    if (canSave && !save.busy && !commit.busy && !removing) void save.run()
  }

  const onPassageKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (gapKey(e)) return
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (passage.trim()) xRef.current?.focus()
  }
  const onExtraKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!summary.ok) pRef.current?.focus()
    else trySave()
  }
  const edit = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    set(e.target.value)
    setStatus('')
  }
  const images = useImageInsert([
    { key: 'passage', label: 'Passage', ref: pRef, value: passage, set: (v) => (setPassage(v), setStatus('')) },
    { key: 'extra', label: 'Extra', ref: xRef, value: extra, set: (v) => (setExtra(v), setStatus('')) }
  ])
  const thisCardGoes = !!removing && !!card.note && removing.removed.includes(card.note.ord)
  return (
    <Panel>
      <div className="col">
        <label>
          Passage
          <textarea
            ref={pRef}
            className="cloze-passage"
            value={passage}
            onChange={edit(setPassage)}
            onKeyDown={onPassageKey}
            {...images.bind('passage')}
            aria-describedby="card-cloze-hint"
            aria-invalid={!summary.ok || undefined}
          />
        </label>
        <label>
          Extra (optional)
          <textarea ref={xRef} className="cloze-extra" value={extra} onChange={edit(setExtra)} onKeyDown={onExtraKey} {...images.bind('extra')} />
        </label>
        <ImageTools images={images} preview={<ClozePreview passage={passage} extra={extra} />} />
        {hasSchedule && (
          <div>
            <Segmented
              name="edit-schedule"
              label="Schedule of cards whose gaps change"
              value={keep ? 'keep' : 'reset'}
              options={SCHEDULE_CHOICES}
              onChange={(v) => setKeep(v === 'keep')}
            />
          </div>
        )}
        <p className="small muted">
          Every card of this passage follows the edit. Cards whose own gaps change regenerate their checks; the others keep
          theirs. A gap number you remove deletes its card.
        </p>
        <ErrorNotice error={save.error || (removing ? undefined : commit.error) || preview.error} />
        <div className="row">
          <button className="btn primary" aria-disabled={!canSave || undefined} onClick={trySave}>
            Save passage
          </button>
          <span id="card-cloze-hint" aria-live="polite">
            {!summary.ok ? (
              <McqHint errors={summary.errors} />
            ) : (
              <span className="muted small">
                {fresh ? `Makes ${cardsWord(fresh.cards.length)}` : summary.message}
                {fresh?.removed.length ? ` · saving deletes ${cardsWord(fresh.removed.length)} (${gapList(fresh.removed)})` : ''}
              </span>
            )}
          </span>
          <span className="small" role="status">
            {status}
          </span>
        </div>
      </div>
      {removing && (
        <Dialog
          title={`Delete ${cardsWord(removing.removed.length)}?`}
          onClose={() => {
            if (!commit.busy) setRemoving(null)
          }}
          className="cloze-delete-dialog"
        >
          <p>
            The passage no longer has {gapList(removing.removed)}, so saving deletes {removing.removed.length === 1 ? 'its card' : 'their cards'} with
            {removing.removed.length === 1 ? ' its' : ' their'} checks, marks and review history. This can&apos;t be undone.
            {thisCardGoes && ' This card is one of them.'}
          </p>
          <ErrorNotice error={commit.error} />
          <div className="dialog-actions">
            <button className="btn" aria-disabled={commit.busy || undefined} onClick={() => !commit.busy && setRemoving(null)}>
              Cancel
            </button>
            <button className="btn danger" aria-disabled={commit.busy || undefined} onClick={() => !commit.busy && void commit.run(removing)}>
              {commit.busy ? 'Saving…' : `Delete ${cardsWord(removing.removed.length)} and save`}
            </button>
          </div>
        </Dialog>
      )}
    </Panel>
  )
}
