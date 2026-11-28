import { useEffect, useRef, useState } from 'react'
import { validateMcq } from '@shared/mcq'
import { NOTES_CAPPED_MESSAGE, NOTES_MAX_CHARS, notesTooLongMessage } from '@shared/notes'
import { sourceLimitsText, type PickedSource, type SourceFormats } from '@shared/sources'
import type { McqOptionInput, NoteDraft, NotesCardKind } from '@shared/types'
import { ApiError, call } from '../api'
import { nothingFocused } from './keyboard'
import { Segmented } from './Segmented'
import { SourceSections } from './SourceSections'
import { ErrorNotice } from './ui'

const KINDS: { value: NotesCardKind; label: string }[] = [
  { value: 'free', label: 'Free text' },
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'mix', label: 'Mix' }
]

type Item = { id: number; draft: NoteDraft; error?: unknown }

/**
 * Where focus goes once a draft action has re-rendered the list: back to `trigger` while it is still shown and
 * enabled, else the first draft of `order` (ids at action time) from `from` on that is still listed, else the
 * nearest before it, else the first draft, else Generate. `undo` targets the Undo button instead.
 */
type Refocus = { trigger: Element | null; order: number[]; from: number } | { trigger: Element | null; undo: true }

/** A multiple-choice draft as create options: the answer first and marked correct. */
export const draftOptions = (d: Extract<NoteDraft, { kind: 'mcq' }>): McqOptionInput[] => [
  { text: d.answer, correct: true },
  ...d.wrong.map((text) => ({ text, correct: false }))
]

/** The rules a draft breaks; empty when it can be kept. */
export function noteDraftErrors(d: NoteDraft): string[] {
  if (d.kind === 'mcq') {
    const v = validateMcq(d.question, draftOptions(d))
    return v.ok ? [] : v.errors
  }
  return [...(d.question.trim() ? [] : ['Write a question']), ...(d.answer.trim() ? [] : ['Write an answer'])]
}

/** Where focus goes once a From file… step has re-rendered: From file…, the first section, or the Notes box. */
type FileFocus = 'file' | 'section' | 'notes'

const plural = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`

/**
 * Write cards' From notes view: paste notes (or take sections of a file with From file…), pick the card type,
 * Generate, then review the drafts. Nothing is saved until a draft is kept; kept drafts go into `deckId` through the
 * normal create paths. A picked file's text lives only in this view's state.
 */
export function NotesDrafts({ deckId, onSaved }: { deckId: string | null; onSaved: () => void }) {
  const [notes, setNotes] = useState('')
  const [kind, setKind] = useState<NotesCardKind>('free')
  const [items, setItems] = useState<Item[]>([])
  const [capped, setCapped] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [saving, setSaving] = useState(false)
  // Drafts removed by Discard all, edits included, while Undo is offered (until the next action).
  const [undone, setUndone] = useState<Item[] | null>(null)
  // Each Generate gets a number; Cancel moves it on, so a late reply for an older run is ignored.
  const run = useRef(0)
  const nextId = useRef(0)
  // Focus after Keep, Discard, Keep all, Discard all and Undo, which remove or disable the pressed button.
  const [refocus, setRefocus] = useState<Refocus | null>(null)
  const notesRef = useRef<HTMLTextAreaElement>(null)
  const generateRef = useRef<HTMLButtonElement>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const firsts = useRef(new Map<number, HTMLTextAreaElement>())
  const focusAfter = (trigger: Element | null, from: number) => setRefocus({ trigger, order: items.map((it) => it.id), from })

  // From file…: the readable formats (for the limits sentence), the read in progress, the picked file and its refusal.
  const [formats, setFormats] = useState<SourceFormats | null>(null)
  const [reading, setReading] = useState(false)
  const [source, setSource] = useState<PickedSource | null>(null)
  const [fileError, setFileError] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [fileFocus, setFileFocus] = useState<{ to: FileFocus; trigger: Element | null } | null>(null)
  // The Notes text Use selected replaced, while its Undo is offered (until Notes is edited, Generate or another pick).
  const [replaced, setReplaced] = useState<string | null>(null)
  // Each pick gets a number; Cancel moves it on, so a late answer for an older pick is ignored.
  const fileRun = useRef(0)
  const readingRef = useRef(false)
  const sourceKey = useRef(0)
  const fileRef = useRef<HTMLButtonElement>(null)
  const sectionRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    call('sources:formats').then(
      (f) => live && setFormats(f),
      () => undefined
    )
    return () => {
      live = false
      // Leaving Write cards stops a read still running.
      if (readingRef.current) void call('sources:cancel').catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    if (!fileFocus) return
    setFileFocus(null)
    const t = fileFocus.trigger
    // The user has moved on: leave focus where they put it.
    if (!nothingFocused() && document.activeElement !== t) return
    const el = fileFocus.to === 'section' ? sectionRef.current : fileFocus.to === 'notes' ? notesRef.current : fileRef.current
    el?.focus()
  }, [fileFocus])

  const setReadingNow = (on: boolean) => {
    readingRef.current = on
    setReading(on)
  }
  const pickFile = async (trigger: Element | null) => {
    if (readingRef.current || busy) return
    const n = ++fileRun.current
    setReadingNow(true)
    setFileError('')
    // A new pick drops the earlier file's sections (and their text) and the offer to undo its Use selected.
    setSource(null)
    setReplaced(null)
    setAnnouncement('Reading the file…')
    try {
      const picked = await call('sources:open')
      if (n !== fileRun.current) return
      if (!picked) {
        setAnnouncement('No file chosen.')
        setFileFocus({ to: 'file', trigger })
        return
      }
      sourceKey.current++
      setSource(picked)
      setAnnouncement(`${picked.name}: ${plural(picked.sections.length, 'section')}, ${plural(picked.characters, 'character')}. Tick the sections to use.`)
      setFileFocus({ to: 'section', trigger })
    } catch (e) {
      if (n !== fileRun.current) return
      // Only the refusal's message: main never sends its cause.
      const message = e instanceof Error ? e.message : String(e)
      setSource(null)
      if (e instanceof ApiError && e.code === 'cancelled') setAnnouncement('Reading cancelled.')
      else {
        setFileError(message)
        setAnnouncement('')
      }
      setFileFocus({ to: 'file', trigger })
    } finally {
      if (n === fileRun.current) setReadingNow(false)
    }
  }
  const cancelRead = (trigger: Element | null) => {
    fileRun.current++
    setReadingNow(false)
    setSource(null)
    void call('sources:cancel').catch(() => undefined)
    setAnnouncement('Reading cancelled.')
    setFileFocus({ to: 'file', trigger })
  }
  /**
   * Use selected: the sections' text replaces the Notes text. Text already there can be brought back with Undo; the
   * drafts' own Undo (after Discard all) is left alone. The status names no file.
   */
  const takeSections = (text: string, count: number, trigger: Element | null) => {
    const before = notes
    setNotes(text)
    setSource(null)
    if (before.trim()) {
      setReplaced(before)
      setAnnouncement(`Notes replaced by ${plural(count, 'section')}. Undo restores what you typed.`)
    } else {
      setReplaced(null)
      setAnnouncement(`Notes filled from ${plural(count, 'section')}.`)
    }
    setFileFocus({ to: 'notes', trigger })
  }
  const undoReplace = (trigger: Element | null) => {
    if (replaced === null) return
    setNotes(replaced)
    setReplaced(null)
    setAnnouncement('Your notes are back.')
    setFileFocus({ to: 'notes', trigger })
  }

  useEffect(() => {
    if (!refocus || saving) return
    setRefocus(null)
    const t = refocus.trigger
    // The user has moved on: leave focus where they put it.
    if (!nothingFocused() && document.activeElement !== t) return
    if (t instanceof HTMLElement && t.isConnected && !(t as HTMLButtonElement).disabled) return t.focus()
    if ('undo' in refocus) return undoRef.current?.focus()
    const listed = new Set(items.map((it) => it.id))
    const { order, from } = refocus
    const id = order.slice(from).find((x) => listed.has(x)) ?? order.slice(0, from).reverse().find((x) => listed.has(x)) ?? items[0]?.id
    const el = id === undefined ? (generateRef.current?.disabled ? notesRef.current : generateRef.current) : firsts.current.get(id)
    el?.focus()
  }, [refocus, items, saving])

  // After Generate (which disables itself while it runs, dropping focus): the first new draft, or Generate on failure.
  const [generated, setGenerated] = useState<{ first: number | null } | null>(null)
  useEffect(() => {
    if (!generated) return
    setGenerated(null)
    if (!nothingFocused() && document.activeElement !== generateRef.current) return
    const el = generated.first === null ? generateRef.current : firsts.current.get(generated.first)
    el?.focus()
  }, [generated])

  const tooLong = notes.trim().length > NOTES_MAX_CHARS
  const canGenerate = !busy && !!notes.trim() && !tooLong

  const generate = async () => {
    if (!canGenerate) return
    const n = ++run.current
    setUndone(null)
    setReplaced(null)
    setBusy(true)
    setError(undefined)
    setCapped(false)
    try {
      const res = await call('notes:generateCards', { notes, kind })
      if (n !== run.current) return
      // New drafts join any not yet kept or discarded, so a second run never loses edits.
      const added = res.drafts.map((draft) => ({ id: nextId.current++, draft }))
      setItems((list) => [...list, ...added])
      setCapped(res.capped)
      setGenerated({ first: added[0]?.id ?? null })
    } catch (e) {
      if (n === run.current) {
        setError(e)
        setGenerated({ first: null })
      }
    } finally {
      if (n === run.current) setBusy(false)
    }
  }
  const cancel = () => {
    run.current++
    setBusy(false)
  }

  const edit = (id: number, draft: NoteDraft) => setItems((list) => list.map((it) => (it.id === id ? { ...it, draft, error: undefined } : it)))
  const remove = (ids: number[]) => setItems((list) => list.filter((it) => !ids.includes(it.id)))
  const discardAll = (trigger: Element | null) => {
    setUndone(items)
    setItems([])
    setRefocus({ trigger, undo: true })
  }
  const undo = (trigger: Element | null) => {
    const back = undone ?? []
    setItems((list) => [...back, ...list])
    setUndone(null)
    // The restored drafts go first: land on the first of them.
    setRefocus({ trigger, order: back.map((it) => it.id), from: 0 })
  }

  /** Saves one draft as edited; returns whether it was saved. */
  const save = async (it: Item): Promise<boolean> => {
    if (!deckId || noteDraftErrors(it.draft).length) return false
    try {
      const d = it.draft
      if (d.kind === 'mcq') await call('cards:createMcq', deckId, d.question, draftOptions(d))
      else await call('cards:create', deckId, d.question, d.answer)
      return true
    } catch (e) {
      setItems((list) => list.map((x) => (x.id === it.id ? { ...x, error: e } : x)))
      return false
    }
  }
  const keep = async (list: Item[], trigger: Element | null) => {
    focusAfter(trigger, Math.max(0, items.findIndex((it) => it.id === list[0]?.id)))
    setSaving(true)
    const kept: number[] = []
    try {
      for (const it of list) if (await save(it)) kept.push(it.id)
    } finally {
      remove(kept)
      setSaving(false)
      if (kept.length) onSaved()
    }
  }

  return (
    <div className="col">
      <label>
        Notes
        <textarea ref={notesRef} value={notes} rows={12} disabled={busy} onChange={(e) => {
            setNotes(e.target.value)
            setUndone(null)
            setReplaced(null)
          }} placeholder="Paste your notes" />
      </label>
      {replaced !== null && (
        <div className="row">
          <button type="button" className="btn small" aria-label="Undo replacing notes" onClick={(e) => undoReplace(e.currentTarget)}>
            Undo
          </button>
          <span className="small muted">Notes replaced by the file’s sections.</span>
        </div>
      )}
      <div className="row">
        <button
          ref={fileRef}
          type="button"
          className="btn small"
          disabled={busy}
          aria-disabled={reading || undefined}
          aria-busy={reading || undefined}
          aria-describedby="from-file-limits"
          onClick={(e) => void pickFile(e.currentTarget)}
        >
          {reading ? 'Reading…' : 'From file…'}
        </button>
        {reading && (
          <button type="button" className="btn small" onClick={(e) => cancelRead(e.currentTarget)}>
            Cancel
          </button>
        )}
        <span id="from-file-limits" className="small muted from-file-limits">
          {formats ? sourceLimitsText(formats) : ''}
        </span>
      </div>
      <span className="visually-hidden" role="status">
        {announcement}
      </span>
      {fileError && (
        <div className="notice bad" role="alert">
          {fileError}
        </div>
      )}
      {source && (
        <SourceSections
          key={sourceKey.current}
          source={source}
          limit={NOTES_MAX_CHARS}
          disabled={busy}
          firstRef={sectionRef}
          onUse={(text, count, trigger) => takeSections(text, count, trigger)}
        />
      )}
      <div>
        <Segmented name="notes-kind" label="Draft type" value={kind} options={KINDS} disabled={busy} onChange={(k) => {
            setKind(k)
            setUndone(null)
          }} />
      </div>
      <div className="row">
        <button ref={generateRef} type="button" className="btn primary" disabled={!canGenerate} onClick={generate}>
          {busy ? 'Generating…' : 'Generate'}
        </button>
        {busy && (
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
        )}
        {tooLong && <span className="small muted">{notesTooLongMessage(notes.trim().length)}</span>}
      </div>
      {error !== undefined && (
        <div className="notice bad spread">
          <span>{error instanceof Error ? error.message : String(error)}</span>
          <button type="button" className="btn small" disabled={!canGenerate} onClick={generate}>
            Retry
          </button>
        </div>
      )}

      {undone && (
        <div className="row">
          <span className="small muted">Discarded {undone.length}</span>
          <button ref={undoRef} type="button" className="btn small" onClick={(e) => undo(e.currentTarget)}>
            Undo
          </button>
        </div>
      )}
      {items.length > 0 && (
        <div className="col" aria-label="Drafts" role="list">
          <div className="spread">
            <strong>
              {items.length} draft{items.length === 1 ? '' : 's'}
            </strong>
            <div className="row">
              {!deckId && <span className="small muted">Choose a deck</span>}
              <button type="button" className="btn small" disabled={saving || !deckId} onClick={(e) => keep(items, e.currentTarget)}>
                Keep all
              </button>
              <button type="button" className="btn small" disabled={saving} onClick={(e) => discardAll(e.currentTarget)}>
                Discard all
              </button>
            </div>
          </div>
          {capped && <span className="small muted">{NOTES_CAPPED_MESSAGE}</span>}
          {items.map((it, i) => (
            <DraftItem
              key={it.id}
              n={i + 1}
              item={it}
              deckId={deckId}
              saving={saving}
              onChange={(d) => edit(it.id, d)}
              questionRef={(el) => {
                if (el) firsts.current.set(it.id, el)
                else firsts.current.delete(it.id)
              }}
              onKeep={(trigger) => keep([it], trigger)}
              onDiscard={(trigger) => {
                focusAfter(trigger, i)
                remove([it.id])
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function DraftItem({
  n,
  item,
  deckId,
  saving,
  onChange,
  questionRef,
  onKeep,
  onDiscard
}: {
  n: number
  item: Item
  deckId: string | null
  saving: boolean
  onChange: (d: NoteDraft) => void
  /** Receives the Question field, the draft's first control, where focus lands after a neighbour leaves. */
  questionRef: (el: HTMLTextAreaElement | null) => void
  onKeep: (trigger: Element) => void
  onDiscard: (trigger: Element) => void
}) {
  const d = item.draft
  const errors = noteDraftErrors(d)
  return (
    <div className="panel col" role="listitem" aria-label={`Draft ${n}`}>
      <span className="small muted">{d.kind === 'mcq' ? 'Multiple choice' : 'Free text'}</span>
      <div className="field">
        <span className="field-label">Question</span>
        <textarea ref={questionRef} aria-label={`Draft ${n} question`} value={d.question} onChange={(e) => onChange({ ...d, question: e.target.value })} />
      </div>
      {d.kind === 'free' ? (
        <div className="field">
          <span className="field-label">Answer</span>
          <textarea aria-label={`Draft ${n} answer`} value={d.answer} onChange={(e) => onChange({ ...d, answer: e.target.value })} />
        </div>
      ) : (
        <div className="field">
          <span className="field-label">Options</span>
          <div className="mcq-options">
            <div className="mcq-option correct">
              <span className="mcq-option-label small">Answer</span>
              <input className="grow" aria-label={`Draft ${n} answer`} value={d.answer} onChange={(e) => onChange({ ...d, answer: e.target.value })} />
            </div>
            {d.wrong.map((w, j) => (
              <div key={j} className="mcq-option">
                <span className="mcq-option-label small">Option</span>
                <input
                  className="grow"
                  aria-label={`Draft ${n} wrong option ${j + 1}`}
                  value={w}
                  onChange={(e) => onChange({ ...d, wrong: d.wrong.map((x, k) => (k === j ? e.target.value : x)) })}
                />
              </div>
            ))}
          </div>
        </div>
      )}
      <ErrorNotice error={item.error} />
      <div className="row">
        <button type="button" className="btn small primary" aria-label={`Keep draft ${n}`} disabled={saving || !deckId || errors.length > 0} onClick={(e) => onKeep(e.currentTarget)}>
          Keep
        </button>
        <button type="button" className="btn small" aria-label={`Discard draft ${n}`} disabled={saving} onClick={(e) => onDiscard(e.currentTarget)}>
          Discard
        </button>
        {errors.length > 0 && <span className="small muted">{errors.join(' · ')}</span>}
      </div>
    </div>
  )
}
