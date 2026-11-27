import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { parseCloze } from '@shared/cloze'
import { MEDIA_MAX_BYTES, MEDIA_MIME_TYPES, MEDIA_TOO_LARGE, MEDIA_UNSUPPORTED } from '@shared/media'
import { mediaRef } from '@shared/richText'
import { call } from '../api'
import { ClozeText } from './ClozeText'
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
  busy: boolean
  error: string
  status: string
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

/**
 * Images in an editor's text fields (card-authoring spec): a pasted image or dropped image file is stored with
 * media:add and `![](media:<hash>)` is inserted at the field's caret; `pick` does the same for a file chosen in the
 * system dialog (media:pickImage), into the field that last had focus. A file that is not a PNG/JPEG/GIF/WebP (by its
 * type; main checks the bytes) or is over 5 MB inserts nothing and sets `error`. A paste without files is left alone.
 */
export function useImageInsert(fields: ImageField[]): ImageInsert {
  const fieldsRef = useRef(fields)
  fieldsRef.current = fields
  const last = useRef<string | null>(null)
  const working = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [preview, setPreview] = useState(false)
  // Where the caret goes once the field shows its new text.
  const caret = useRef<{ key: string; value: string; pos: number } | null>(null)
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
    if (!f) return
    const value = f.value
    const sel = selectionOf(f)
    const start = Math.min(sel.start, value.length)
    const end = Math.min(Math.max(sel.end, start), value.length)
    const text = refs.join(' ')
    const next = value.slice(0, start) + text + value.slice(end)
    caret.current = { key, value: next, pos: start + text.length }
    f.set(next)
    setStatus(refs.length === 1 ? `Image added to ${f.label}.` : `${refs.length} images added to ${f.label}.`)
  }

  /** Runs one add at a time; a refusal or failure shows as `error`. */
  const work = async (job: () => Promise<void>) => {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError('')
    setStatus('Adding image…')
    try {
      await job()
    } catch (e) {
      setStatus('')
      setError(`Image not added: ${errorText(e)}`)
    } finally {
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
      for (const f of files) refs.push(mediaRef(await call('media:add', await readBytes(f))))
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
      if (!f) return
      const hash = await call('media:pickImage')
      if (!hash) return setStatus('')
      insert(f.key, [mediaRef(hash)])
    })

  return { bind, pick, fields, busy, error, status, preview, togglePreview: () => setPreview((p) => !p) }
}

/**
 * An editor's image controls: Insert image…, the Preview toggle, a live status line, the refusal message and, while
 * Preview is on, the draft drawn as the card shows it (`preview`, else each field under its label).
 */
export function ImageTools({ images, preview }: { images: ImageInsert; preview?: ReactNode }) {
  return (
    <div className="image-tools">
      <div className="row image-tools-row">
        <button type="button" className="btn small" aria-busy={images.busy || undefined} onClick={() => void images.pick()}>
          Insert image…
        </button>
        <button type="button" className="btn small" aria-pressed={images.preview} onClick={images.togglePreview}>
          Preview
        </button>
        <span className="small muted" aria-live="polite">
          {images.status}
        </span>
      </div>
      {images.error && (
        <span className="small image-tools-error" role="alert">
          {images.error}
        </span>
      )}
      {images.preview && (
        <div className="image-preview" role="region" aria-label="Preview">
          {preview ?? images.fields.map((f) => <PreviewField key={f.key} label={f.label} text={f.value} />)}
        </div>
      )}
    </div>
  )
}

/** One field of the preview: its label, then its text drawn formatted. */
export function PreviewField({ label, text, children }: { label: string; text: string; children?: ReactNode }) {
  return (
    <div className="image-preview-field">
      <span className="image-preview-label small muted">{label}</span>
      {!text.trim() ? <span className="small muted">Nothing written yet.</span> : (children ?? <RichText text={text} />)}
    </div>
  )
}

/**
 * A cloze editor's preview: the passage with every gap filled in (none highlighted, so it doesn't depend on which gap
 * makes which card), then the extra. A passage that doesn't parse yet is drawn as plain formatted text.
 */
export function ClozePreview({ passage, extra }: { passage: string; extra: string }) {
  return (
    <>
      <PreviewField label="Passage" text={passage}>
        {parseCloze(passage).ok ? <ClozeText text={passage} n={0} /> : <RichText text={passage} />}
      </PreviewField>
      <PreviewField label="Extra" text={extra} />
    </>
  )
}
