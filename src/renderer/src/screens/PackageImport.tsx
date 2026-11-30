import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type {
  ImportMode,
  PackageFieldMapping,
  PackageImportOptions,
  PackageImportPlan,
  PackageImportResult,
  PackageNoteTypeSummary,
  PackageSkipReason
} from '@shared/types'
import { shortPath } from '@shared/deckTree'
import { mediaRefs } from '@shared/richText'
import { ApiError, call } from '../api'
import { DeckPicker } from '../components/DeckPicker'
import { landOn } from '../components/keyboard'
import { MediaSourceContext } from '../components/MediaImage'
import { RichText } from '../components/RichText'
import { ModelCallNote } from '../components/ui'

/** Beside Import & generate checks (here and in the CSV / text import): what it asks for, and what it costs. */
export const IMPORT_COST_NOTE = "Import & generate checks asks the check generator for each free-text card's checks (one model call per card)."

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

/** How long a choice must stay before the preview is re-planned with it. */
export const REPLAN_DELAY_MS = 200

const CANCELLED = 'Import cancelled: the deck package (.apkg) was closed. Choose it again to go on.'

/** What the package import is doing. A request's reply is used only while it is the latest request (`seq`). */
type Phase =
  | { name: 'idle' }
  | { name: 'opening' }
  | {
      name: 'ready'
      fileName: string
      plan: PackageImportPlan
      work: null | 'replanning' | 'committing'
    }
  /** The package was closed by a cancel, a time limit or an error; `message` says why. */
  | { name: 'closed'; message: string; error: boolean }

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** Main reports a package that is no longer open (cancelled, timed out or closed) with this code. */
const isClosed = (e: unknown) => e instanceof ApiError && e.code === 'cancelled'

/** The phrases the Library's flash adds after "Imported N cards into …" for a package import. */
export function packageSummary(res: PackageImportResult, history: boolean): string[] {
  const out: string[] = []
  if (!history) out.push('started new, without review history')
  else out.push(res.reviews ? `${plural(res.reviews, 'review history entry', 'review history entries')} kept` : 'no review history to keep')
  if (res.reviewsDropped)
    out.push(`${plural(res.reviewsDropped, 'oldest history entry', 'oldest history entries')} left out: at most 250,000 are kept per import`)
  if (res.images) out.push(plural(res.images, 'image'))
  if (res.duplicates) out.push(`${plural(res.duplicates, 'duplicate')} skipped`)
  if (res.suspended) out.push(`${res.suspended.toLocaleString()} suspended`)
  return out
}

/**
 * The deck package (.apkg) part of the import panel (deck-package-import spec): "Choose deck package…" asks main for
 * the file (the renderer never sends a path or bytes), then the preview — counts, note type field choices, skipped
 * items, samples drawn formatted, "Bring review history" and the import modes. Changing a choice re-plans. Opening
 * and re-planning show progress with Cancel; a cancel, time limit or error closes the package and says so.
 */
export function PackageImport({
  includeArchived,
  reset,
  onActive,
  onBusy,
  onImported
}: {
  includeArchived?: boolean
  /** Changes when the delimited file field is used: an open package is closed. */
  reset: number
  /** Whether a package is open (the panel clears the delimited file and its preview then). */
  onActive: (active: boolean) => void
  /** Whether an import is being committed: the panel ignores Close, Esc and file picks meanwhile. */
  onBusy?: (busy: boolean) => void
  onImported: (result: PackageImportResult, mode: ImportMode, details: string[]) => void
}) {
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const [options, setOptions] = useState<PackageImportOptions>({})
  const [history, setHistory] = useState(true)
  const [status, setStatus] = useState('')
  const [commitError, setCommitError] = useState<string | null>(null)
  const [images, setImages] = useState<Map<string, string | null>>(new Map())
  const seq = useRef(0)
  /** Whether main may hold a package for this panel (closed on unmount). */
  const held = useRef(false)
  const requested = useRef(new Set<string>())
  /** Counts changes of the package the panel shows (opened, closed, reset): an image read only closes the one it read. */
  const shown = useRef(0)
  /** An open is in flight (its file dialog may still show). */
  const openingRef = useRef(false)
  /** Why the shown package was closed by an image read while an open was in flight; applied if that open is dropped. */
  const lostWhileOpening = useRef<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [focusTo, setFocusTo] = useState<null | 'heading' | 'trigger'>(null)

  const active = phase.name === 'ready'
  useEffect(() => onActive(active), [active]) // eslint-disable-line react-hooks/exhaustive-deps
  const committing = phase.name === 'ready' && phase.work === 'committing'
  useEffect(() => onBusy?.(committing), [committing]) // eslint-disable-line react-hooks/exhaustive-deps
  /** A commit in flight: it runs to the end, and its summary reaches onImported, even if the panel unmounts. */
  const committingRef = useRef(false)
  /** The running commit's cancel token: main stops a commit only for a cancel that brings it (this panel's own). */
  const commitToken = useRef<string | undefined>(undefined)
  /** Cancels this panel's work in main; a commit someone else started is left alone. */
  const cancelInMain = useCallback(() => void call('packageImport:cancel', commitToken.current).catch(() => undefined), [])
  const onImportedRef = useRef(onImported)
  onImportedRef.current = onImported

  useEffect(() => {
    if (focusTo === 'heading' && heading.current) {
      landOn(heading.current)
      // landOn doesn't scroll; the preview may start below the fold.
      heading.current.scrollIntoView?.({ block: 'start' })
    }
    if (focusTo === 'trigger') trigger.current?.focus()
    if (focusTo) setFocusTo(null)
  }, [focusTo])

  // Closing the panel closes the package (and stops anything it is doing), except a commit, which finishes and reports.
  useEffect(
    () => () => {
      if (committingRef.current) return
      seq.current++
      if (held.current) cancelInMain()
    },
    // cancelInMain never changes, so this cleanup still runs only on unmount.
    [cancelInMain]
  )

  const closeWith = useCallback((message: string, error: boolean) => {
    shown.current++
    held.current = false
    setPhase({ name: 'closed', message, error })
    setStatus(message)
    setFocusTo('trigger')
  }, [])

  // The delimited file field was used: close the package.
  const firstReset = useRef(reset)
  useEffect(() => {
    if (reset === firstReset.current) return
    seq.current++
    shown.current++
    if (held.current) cancelInMain()
    held.current = false
    setPhase({ name: 'idle' })
    setStatus('')
  }, [reset, cancelInMain])

  const choose = async () => {
    // Ignored while an open is in flight: a second open would only supersede the first.
    if (phase.name === 'opening' || (phase.name === 'ready' && phase.work === 'committing')) return
    const before = phase
    const wasHeld = held.current
    // From here main may hold a package for this panel, even if this request is superseded.
    held.current = true
    const my = ++seq.current
    setCommitError(null)
    setPhase({ name: 'opening' })
    setStatus('Opening the deck package (.apkg)…')
    openingRef.current = true
    lostWhileOpening.current = null
    try {
      const opened = await call('packageImport:open').finally(() => (openingRef.current = false))
      if (my !== seq.current) return
      if (!opened) {
        // Dialog cancelled: whatever was open stays open, unless an image read closed it meanwhile.
        held.current = wasHeld
        if (lostWhileOpening.current !== null) return closeWith(lostWhileOpening.current, true)
        setPhase(before)
        setStatus('')
        return
      }
      shown.current++
      requested.current = new Set()
      setImages(new Map())
      setOptions({})
      setHistory(true)
      setPhase({
        name: 'ready',
        fileName: opened.fileName,
        plan: opened.plan,
        work: null
      })
      setStatus(`Preview ready: ${plural(opened.plan.toImport, 'card')} to import from ${opened.fileName}.`)
      setFocusTo('heading')
    } catch (e) {
      if (my !== seq.current) return
      closeWith(errorText(e), true)
    }
  }

  // Quick changes (arrow keys through a field list) are coalesced: only the latest choice, once it has settled for
  // REPLAN_DELAY_MS, is planned in the worker.
  const replanTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(replanTimer.current), [])
  const replan = (next: PackageImportOptions) => {
    if (phase.name !== 'ready') return
    const my = ++seq.current
    setOptions(next)
    setCommitError(null)
    setPhase((p) => (p.name === 'ready' ? { ...p, work: 'replanning' } : p))
    setStatus('Updating the preview…')
    clearTimeout(replanTimer.current)
    replanTimer.current = setTimeout(async () => {
      if (my !== seq.current) return
      try {
        const plan = await call('packageImport:preview', next)
        if (my !== seq.current) return
        setPhase((p) => (p.name === 'ready' ? { ...p, plan, work: null } : p))
        setStatus(`Preview updated: ${plural(plan.toImport, 'card')} to import.`)
      } catch (e) {
        if (my !== seq.current) return
        closeWith(errorText(e), true)
      }
    }, REPLAN_DELAY_MS)
  }

  const cancel = () => {
    seq.current++
    cancelInMain()
    closeWith(CANCELLED, false)
  }

  const commit = async (mode: ImportMode) => {
    if (phase.name !== 'ready' || phase.work) return
    const my = ++seq.current
    committingRef.current = true
    const cancelToken = crypto.randomUUID()
    commitToken.current = cancelToken
    setCommitError(null)
    setPhase({ ...phase, work: 'committing' })
    setStatus('Importing…')
    try {
      const res = await call('packageImport:commit', options, {
        history,
        mode,
        cancelToken
      })
      committingRef.current = false
      commitToken.current = undefined
      // Main closed the package after the commit.
      held.current = false
      shown.current++
      if (my !== seq.current) return
      onImportedRef.current(res, mode, packageSummary(res, history))
    } catch (e) {
      committingRef.current = false
      commitToken.current = undefined
      if (my !== seq.current) return
      if (isClosed(e)) return closeWith(errorText(e), true)
      setPhase({ ...phase, work: null })
      setCommitError(errorText(e))
      setStatus(`Import failed: ${errorText(e)}`)
    }
  }

  // Sample images: from the media store when stored, else read from the open package (nothing is stored).
  const plan = phase.name === 'ready' ? phase.plan : null
  const hashes = useMemo(() => (plan ? [...new Set(plan.sample.flatMap((s) => [...mediaRefs(s.question), ...mediaRefs(s.answer)]))] : []), [plan])
  useEffect(() => {
    for (const hash of hashes) {
      if (requested.current.has(hash)) continue
      requested.current.add(hash)
      const my = requested.current
      const at = shown.current
      call('packageImport:image', hash)
        .catch((e: unknown) => {
          // The read closed the package (its time limit passed): show that now, not at the next re-plan, unless the
          // panel shows another package (or none) by now, or a commit runs, whose own result is shown.
          if (!isClosed(e) || at !== shown.current || committingRef.current) return null
          if (openingRef.current) {
            lostWhileOpening.current = errorText(e)
            return null
          }
          // A re-plan in flight answers for a package that is gone: ignore it.
          seq.current++
          closeWith(errorText(e), true)
          return null
        })
        .then((src) => requested.current === my && setImages((m) => new Map(m).set(hash, src)))
    }
  }, [hashes, closeWith])
  const source = useCallback((hash: string) => images.get(hash), [images])

  const opening = phase.name === 'opening'
  const working = phase.name === 'ready' ? phase.work : null

  return (
    <div className="package-import">
      <div className="row">
        <span className="small">Or a deck package (.apkg):</span>
        <button ref={trigger} className="btn small" aria-disabled={opening || working === 'committing' ? true : undefined} onClick={() => void choose()}>
          Choose deck package…
        </button>
        <span className="small muted">Up to 500 MB and 50,000 cards; images over 5 MB are left out.</span>
      </div>
      <div className="row package-progress">
        <span role="status" className={phase.name === 'closed' && phase.error ? 'small' : 'small muted'}>
          {phase.name === 'closed' ? '' : status}
        </span>
        {(opening || working === 'replanning') && (
          <button className="btn small" onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
      {phase.name === 'closed' && (
        <div className={`notice small ${phase.error ? 'bad' : 'info'}`} role="alert">
          {phase.message}
          {phase.error && ' You can choose a deck package (.apkg) again.'}
        </div>
      )}
      {phase.name === 'ready' && (
        <MediaSourceContext.Provider value={source}>
          <PackagePreview
            headingRef={heading}
            fileName={phase.fileName}
            plan={phase.plan}
            options={options}
            history={history}
            busy={!!working}
            committing={working === 'committing'}
            includeArchived={includeArchived}
            onMapping={(id, mapping) =>
              replan({
                ...options,
                mappings: { ...options.mappings, [id]: mapping }
              })
            }
            onFallback={(fallbackDeckId) => replan({ ...options, fallbackDeckId })}
            onHistory={setHistory}
            onCommit={(mode) => void commit(mode)}
          />
          {commitError && (
            <div className="notice bad" role="alert">
              {commitError}
            </div>
          )}
        </MediaSourceContext.Provider>
      )}
    </div>
  )
}

function PackagePreview({
  headingRef,
  fileName,
  plan,
  options,
  history,
  busy,
  committing,
  includeArchived,
  onMapping,
  onFallback,
  onHistory,
  onCommit
}: {
  headingRef: RefObject<HTMLHeadingElement>
  fileName: string
  plan: PackageImportPlan
  options: PackageImportOptions
  history: boolean
  busy: boolean
  committing: boolean
  includeArchived?: boolean
  onMapping: (noteTypeId: number, mapping: PackageFieldMapping) => void
  onFallback: (id: string | null) => void
  onHistory: (on: boolean) => void
  onCommit: (mode: ImportMode) => void
}) {
  const m = plan.media
  const mediaNotes = [
    m.tooLarge && `${plural(m.tooLarge, 'image')} over 5 MB left out`,
    m.unsupported && `${plural(m.unsupported, 'image')} in an unsupported format left out (PNG, JPEG, GIF and WebP are imported)`,
    m.damaged && `${plural(m.damaged, 'damaged image')} left out`,
    m.missing && `${plural(m.missing, 'image')} missing from the package left out`,
    m.sounds && `${plural(m.sounds, 'sound')} left out: sounds aren’t supported`,
    m.formattingDropped && `${plural(m.formattingDropped, 'card')} with some formatting dropped so the text reads as written`
  ].filter((s): s is string => !!s)
  const showFallback = plan.needsFallback || !!options.fallbackDeckId
  // Busy (re-planning or importing) keeps the buttons focusable, so focus stays on the pressed one: aria-disabled.
  const disabled = !plan.toImport || plan.needsFallback

  return (
    <div className="package-preview" aria-busy={busy || undefined}>
      <h4 ref={headingRef} className="package-heading">
        Deck package (.apkg): {fileName}
      </h4>
      <p className="package-counts">
        <strong>{plural(plan.toImport, 'card')}</strong> to import · {plural(plan.newDecks.length, 'new deck')} · {plural(plan.tags.distinct, 'tag')} ·{' '}
        {plural(m.images, 'image')} · {plural(plan.history.reviews, 'history entry', 'history entries')}
        {plan.history.cards > 0 && ` on ${plural(plan.history.cards, 'card')}`}
        {plan.suspended > 0 && ` · ${plan.suspended.toLocaleString()} suspended`}
      </p>
      {plan.newDecks.length > 0 && (
        <p className="small">
          New decks:{' '}
          {plan.newDecks.map((d, i) => (
            <span key={d}>
              {i > 0 && ', '}
              <span title={d}>“{shortPath(d)}”</span>
            </span>
          ))}
        </p>
      )}

      <div className="package-note-types">
        {plan.noteTypes.map((nt) => (
          <NoteTypeRow key={nt.id} nt={nt} mapping={options.mappings?.[String(nt.id)] ?? nt.mapping} onMapping={(mp) => onMapping(nt.id, mp)} />
        ))}
      </div>

      {plan.skipReasons.length > 0 && (
        <div className="package-skips">
          <span className="small">Not imported:</span>
          <ul className="small">
            {plan.skipReasons.map((r) => (
              <li key={r.reason}>
                <strong>{plural(r.count, r.unit === 'notes' ? 'note' : 'card')}</strong>: {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan.tags.dropped > 0 && (
        <p className="small muted">{plural(plan.tags.dropped, 'tag')} dropped: tags can’t be longer than 40 characters, and a card keeps at most 20.</p>
      )}
      {mediaNotes.length > 0 && <div className="notice info small">{mediaNotes.join(' · ')}</div>}

      {showFallback && (
        <div className="toolbar">
          <span className="small">Deck for notes without one:</span>
          <DeckPicker
            mode="single"
            value={options.fallbackDeckId ?? null}
            onChange={onFallback}
            includeArchived={includeArchived}
            create
            placeholder="Choose or create a deck…"
          />
        </div>
      )}

      <label className="inline package-history">
        <input type="checkbox" checked={history} disabled={committing} onChange={(e) => onHistory(e.target.checked)} />
        Bring review history
      </label>
      <p className="small muted">
        {history
          ? 'Each card’s review history is replayed through the scheduler and kept, so it is due by that history.'
          : 'The cards start new, without review history.'}
      </p>

      {plan.sample.length > 0 && (
        <table className="package-samples">
          <caption className="small muted">Sample cards</caption>
          <thead>
            <tr>
              <th>Question</th>
              <th>Answer</th>
              <th style={{ width: 160 }}>Deck</th>
              <th style={{ width: 120 }}>Tags</th>
            </tr>
          </thead>
          <tbody>
            {plan.sample.map((s, i) => (
              <tr key={i}>
                <td>
                  <RichText text={s.question} />
                </td>
                <td>
                  <RichText text={s.answer} />
                  {s.suspended && <span className="small muted">Suspended</span>}
                </td>
                <td className="muted" title={s.deckName || undefined}>
                  {s.deckName ? shortPath(s.deckName) : '—'}
                </td>
                <td className="muted" style={{ overflowWrap: 'anywhere' }}>
                  {s.tags.length ? s.tags.join(' ') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={disabled} aria-disabled={busy || undefined} onClick={() => !busy && onCommit('manual')}>
          Import as manual
        </button>
        <button
          className="btn primary"
          disabled={disabled}
          aria-disabled={busy || undefined}
          aria-describedby="package-generate-cost"
          onClick={() => !busy && onCommit('generate')}
        >
          Import &amp; generate checks
        </button>
        {plan.needsFallback && <span className="small muted">Choose a deck for notes without one.</span>}
      </div>
      <p className="small muted">
        <ModelCallNote id="package-generate-cost">{IMPORT_COST_NOTE}</ModelCallNote> Generated checks let the marker grade your answers. Manual cards are
        ready to study now and you rate yourself.
      </p>
    </div>
  )
}

/** The mapping with `role` set to `field`; choosing the field the other role uses swaps the two. */
export function remap(mapping: PackageFieldMapping, role: keyof PackageFieldMapping, field: number): PackageFieldMapping {
  const other = role === 'question' ? 'answer' : 'question'
  const next = { ...mapping, [role]: field }
  if (mapping[other] === field) next[other] = mapping[role]
  return next
}

function NoteTypeRow({ nt, mapping, onMapping }: { nt: PackageNoteTypeSummary; mapping: PackageFieldMapping; onMapping: (m: PackageFieldMapping) => void }) {
  const field = (label: string, role: keyof PackageFieldMapping) => (
    <label className="inline">
      {label}
      <select value={mapping[role]} onChange={(e) => onMapping(remap(mapping, role, Number(e.target.value)))}>
        {nt.fieldNames.map((f, i) => (
          <option key={i} value={i}>
            {f || `Field ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <fieldset className="package-note-type">
      <legend>
        Note type “{nt.name}”: {plural(nt.notes, 'note')}, {nt.plannedNotes.toLocaleString()} to import
      </legend>
      {nt.cloze ? (
        <span className="small muted">Cloze notes aren’t supported, so they aren’t imported.</span>
      ) : (
        <div className="toolbar">
          {field('Question', 'question')}
          {field('Answer', 'answer')}
        </div>
      )}
      {nt.skipped.length > 0 && !nt.cloze && (
        <span className="small muted">Not imported: {nt.skipped.map((s) => skipPhrase(s.reason, s.count)).join(' · ')}</span>
      )}
    </fieldset>
  )
}

/** A note type's skip count in a few words; the full reasons are listed under "Not imported". */
function skipPhrase(reason: PackageSkipReason, n: number): string {
  switch (reason) {
    case 'cloze':
      return plural(n, 'cloze note')
    case 'reverseOnly':
      return plural(n, 'reverse-only note')
    case 'invalid':
      return plural(n, 'invalid note')
    case 'duplicate':
      return plural(n, 'duplicate note')
    case 'missingNoteType':
      return `${plural(n, 'note')} of a missing note type`
    case 'noCards':
      return `${plural(n, 'note')} without cards`
    case 'reverse':
      return plural(n, 'reverse card')
    case 'extraTemplates':
      return `${plural(n, 'card')} from other card templates`
  }
}
