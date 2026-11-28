import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { MEDIA_MAX_BYTES, MEDIA_MIME_TYPES, MEDIA_TOO_LARGE, MEDIA_UNSUPPORTED } from '@shared/media'
import { mediaRef } from '@shared/richText'
import { call } from '../api'
import { mediaStored } from './MediaImage'
import { RichText } from './RichText'

/** One text field of an editor that takes images: its textarea, its text and how to change it. */
export interface ImageField {
  /** Unique within the editor. */
  key: string
  /** The field's name, for the preview and the status line ("Image added to Answer."). */
  label: string
  ref: RefObject<HTMLTextAreaElement | null>
  value: string
  /** Called with the field's whole new text; the editor does what typing would (state, discarding stale panels…). */
  set: (value: string) => void
}

/** What `useImageInsert` returns: props for each field's textarea and the state `ImageTools` draws. */
export interface ImageInsert {
  /** Spread on the field's textarea: paste, drop and focus tracking. */
  bind: (key: string) => {
    onFocus: () => void
    onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
    onDragOver: (e: React.DragEvent<HTMLTextAreaElement>) => void
    onDrop: (e: React.DragEvent<HTMLTextAreaElement>) => void
  }
  /** Insert image…: the file dialog, then the image goes into the field that last had focus. */
  pick: () => Promise<void>
  fields: ImageField[]
  /** An add is pending: editors hold their save (aria-disabled) until it settles. */
  busy: boolean
  error: string
  status: string
  /** Counts status changes, so the live region can announce the same text again. */
  statusId: number
  /** For the Insert image… button: focus on it counts as not moved away when an add finishes. */
  pickRef: RefObject<HTMLButtonElement>
  preview: boolean
  togglePreview: () => void
}

type Selection = { start: number; end: number }

const isAllowedType = (type: string) => (MEDIA_MIME_TYPES as readonly string[]).includes(type)
/** A file's bytes (FileReader where Blob.arrayBuffer is missing, as in the test DOM). */
function readBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer().then((b) => new Uint8Array(b))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'))
    reader.readAsArrayBuffer(file)
  })
}
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** The status when a paste, drop or Insert image… comes while an add is pending. */
export const IMAGE_ADD_IGNORED = 'Still adding an image, so this one was ignored.'

/**
 * Images in an editor's text fields (card-authoring spec): a pasted image or dropped image file is stored with
 * media:add and `![](media:<hash>)` is inserted at the field's caret; `pick` does the same for a file chosen in the
 * system dialog (media:pickImage), into the field that last had focus. A file that is not a PNG/JPEG/GIF/WebP (by its
 * type; main checks the bytes) or is over 5 MB inserts nothing and sets `error`. A paste without files is left alone.
 * One add runs at a time; another attempt meanwhile is ignored and announced. When an add finishes, focus goes into
 * the field only if the user hasn't moved it elsewhere (keyboard-navigation spec).
 */
export function useImageInsert(fields: ImageField[]): ImageInsert {
  const fieldsRef = useRef(fields)
  fieldsRef.current = fields
  const last = useRef<string | null>(null)
  const working = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [statusLine, setStatusLine] = useState({ text: '', n: 0 })
  const setStatus = (text: string) => setStatusLine((s) => ({ text, n: s.n + 1 }))
  const pickRef = useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState(false)
  // Where the caret goes once the field shows its new text.
  // `bodyIsHome`: focus on the body counts as not moved (see the layout effect).
  const caret = useRef<{ key: string; value: string; pos: number; bodyIsHome: boolean } | null>(null)
  // What last had focus during the pending add: what had it as the add started, then each control focus moved to.
  const lastFocused = useRef<Element | null>(null)
  const byKey = (key: string | null) => fieldsRef.current.find((f) => f.key === key)

  useLayoutEffect(() => {
    const c = caret.current
    if (!c) return
    const el = byKey(c.key)?.ref.current
    if (!el) {
      caret.current = null
      return
    }
    if (el.value !== c.value) return
    caret.current = null
    // Focus comes back only if it hasn't moved on: still in the field or on Insert image…, or on the body when focus
    // was never anywhere else during the add. Otherwise the body means a control the user moved to was removed.
    const active = document.activeElement
    const onBody = !active || active === document.body
    const home = active === el || active === pickRef.current || (onBody && c.bodyIsHome)
    if (!home) {
      el.setSelectionRange(c.pos, c.pos)
      return
    }
    el.focus()
    el.setSelectionRange(c.pos, c.pos)
  })

  /** The field's selection now (a blurred textarea keeps its own), or its end when it isn't shown. */
  const selectionOf = (f: ImageField): Selection => {
    const el = f.ref.current
    const end = el?.selectionEnd ?? f.value.length
    return { start: el?.selectionStart ?? end, end }
  }

  /**
   * Puts the references in at the field's caret as it is once the store has answered, so text typed (or a caret moved)
   * while the image was being added is kept and the reference lands where the caret is now.
   */
  const insert = (key: string, refs: string[]) => {
    const f = byKey(key)
    // The field went away while the image was added (e.g. the card type changed): nothing to insert into.
    if (!f) return setStatus('')
    const value = f.value
    const sel = selectionOf(f)
    const start = Math.min(sel.start, value.length)
    const end = Math.min(Math.max(sel.end, start), value.length)
    const text = refs.join(' ')
    const next = value.slice(0, start) + text + value.slice(end)
    const seen = lastFocused.current
    const bodyIsHome = !seen || seen === document.body || seen === f.ref.current || seen === pickRef.current
    caret.current = { key, value: next, pos: start + text.length, bodyIsHome }
    f.set(next)
    setStatus(refs.length === 1 ? `Image added to ${f.label}.` : `${refs.length} images added to ${f.label}.`)
  }

  /** Runs one add at a time; a refusal or failure shows as `error`. */
  const work = async (job: () => Promise<void>) => {
    if (working.current) return setStatus(IMAGE_ADD_IGNORED)
    working.current = true
    lastFocused.current = document.activeElement
    const track = (e: FocusEvent) => {
      lastFocused.current = e.target instanceof Element ? e.target : null
    }
    document.addEventListener('focusin', track)
    setBusy(true)
    setError('')
    setStatus('Adding image…')
    try {
      await job()
    } catch (e) {
      setStatus('')
      setError(`Image not added: ${errorText(e)}`)
    } finally {
      document.removeEventListener('focusin', track)
      working.current = false
      setBusy(false)
    }
  }

  const addFiles = (key: string, files: File[]) =>
    work(async () => {
      // A file with no type is left to main, which checks the bytes.
      if (files.some((f) => f.type && !isAllowedType(f.type))) throw new Error(MEDIA_UNSUPPORTED)
      if (files.some((f) => f.size > MEDIA_MAX_BYTES)) throw new Error(MEDIA_TOO_LARGE)
      const refs: string[] = []
      for (const f of files) {
        const hash = await call('media:add', await readBytes(f))
        mediaStored(hash)
        refs.push(mediaRef(hash))
      }
      insert(key, refs)
    })

  const bind = (key: string) => ({
    onFocus: () => {
      last.current = key
    },
    onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      void addFiles(key, files)
    },
    onDragOver: (e: React.DragEvent<HTMLTextAreaElement>) => {
      if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    },
    onDrop: (e: React.DragEvent<HTMLTextAreaElement>) => {
      const files = [...(e.dataTransfer?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      void addFiles(key, files)
    }
  })

  const pick = () =>
    work(async () => {
      const f = byKey(last.current) ?? fieldsRef.current[0]
      if (!f) return setStatus('')
      const hash = await call('media:pickImage')
      if (!hash) return setStatus('')
      mediaStored(hash)
      insert(f.key, [mediaRef(hash)])
    })

  return {
    bind,
    pick,
    fields,
    busy,
    error,
    status: statusLine.text,
    statusId: statusLine.n,
    pickRef,
    preview,
    togglePreview: () => setPreview((p) => !p)
  }
}

/**
 * An editor's image controls: Insert image…, the Preview toggle, a live status line, the refusal message and, while
 * Preview is on, the draft drawn as the card shows it (each field under its label).
 */
export function ImageTools({ images }: { images: ImageInsert }) {
  return (
    <div className="image-tools">
      <div className="row image-tools-row">
        <button ref={images.pickRef} type="button" className="btn small" aria-busy={images.busy || undefined} onClick={() => void images.pick()}>
          Insert image…
        </button>
        <button type="button" className="btn small" aria-pressed={images.preview} onClick={images.togglePreview}>
          Preview
        </button>
        {/* The keyed child is new per status change, so an ignored attempt is announced each time. */}
        <span className="small muted" aria-live="polite">
          {images.status && <span key={images.statusId}>{images.status}</span>}
        </span>
      </div>
      {images.error && (
        <span className="small image-tools-error" role="alert">
          {images.error}
        </span>
      )}
      {images.preview && (
        <div className="image-preview" role="region" aria-label="Preview">
          {images.fields.map((f) => <PreviewField key={f.key} label={f.label} text={f.value} />)}
        </div>
      )}
    </div>
  )
}

/** One field of the preview: its label, then its text drawn formatted. */
function PreviewField({ label, text }: { label: string; text: string }) {
  return (
    <div className="image-preview-field">
      <span className="image-preview-label small muted">{label}</span>
      {!text.trim() ? <span className="small muted">Nothing written yet.</span> : <RichText text={text} />}
    </div>
  )
}
