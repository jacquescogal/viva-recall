import { useEffect, useRef, useState } from 'react'
import type { ImportColumn, ImportMapping, ImportMode, ImportPlan, ImportResult } from '@shared/types'
import { shortPath } from '@shared/deckTree'
import { toPlainText } from '@shared/richText'
import { call } from '../api'
import { DeckPicker } from '../components/DeckPicker'
import { useInlinePanel } from '../components/keyboard'
import { ErrorNotice, FormPanel, ModelCallNote, useAction, useAsync } from '../components/ui'
import { syncFallback, type ImportDefaults } from '../deckPane'
import { IMPORT_COST_NOTE, PackageImport } from './PackageImport'

const MAX_BYTES = 5 * 1024 * 1024
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

/**
 * Library panel: pick a CSV or a plain-text note export, or a deck package (.apkg) (PackageImport), check the preview,
 * then import as manual or for generation.
 */
export function ImportPanel({
  cardsVersion,
  defaults = { fallbackDeckId: null, includeArchived: false },
  onClose,
  onBusy,
  onImported
}: {
  cardsVersion: number
  /** Starting choices (see importDefaults): the deck for cards without one, and whether archived decks are listed. */
  defaults?: ImportDefaults
  onClose: () => void
  /** Whether a deck package import is being committed (Library ignores its Close import button meanwhile). */
  onBusy?: (busy: boolean) => void
  /** `details`: extra summary phrases (a deck package import's history, images, duplicates…). */
  onImported: (result: ImportResult, mode: ImportMode, details?: string[]) => void
}) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<{ mapping?: ImportMapping; hasHeader?: boolean }>({})
  const [fallbackDeckId, setFallbackDeckId] = useState<string | null>(defaults.fallbackDeckId)
  // Left open across a deck change, the panel follows the current deck until a file is picked.
  useEffect(() => setFallbackDeckId((chosen) => syncFallback(chosen, defaults.fallbackDeckId, !!file)), [defaults.fallbackDeckId]) // eslint-disable-line react-hooks/exhaustive-deps
  const options = { ...overrides, fallbackDeckId }

  // Re-planned on every option change and whenever cards change, so duplicate counts stay current.
  const preview = useAsync(
    () => (file ? call('cards:importPreview', file.text, options) : Promise.resolve(null)),
    [file, JSON.stringify(options), cardsVersion]
  )
  const plan = preview.data ?? null

  const run = useAction(async (mode: ImportMode) => {
    const result = await call('cards:import', file!.text, options, mode)
    onImported(result, mode)
  })

  // An open deck package clears the delimited file; using the file field closes the package.
  const [packageReset, setPackageReset] = useState(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const onPackageActive = (active: boolean) => {
    if (!active) return
    setFile(null)
    setFileError(null)
    if (fileInput.current) fileInput.current.value = ''
  }

  // While a deck package import commits, Close, Esc and file picks are ignored, so its summary is always shown.
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const onPackageBusy = (b: boolean) => {
    busyRef.current = b
    setBusy(b)
    onBusy?.(b)
  }
  const close = () => {
    if (!busyRef.current) onClose()
  }

  const pick = async (f: File | undefined) => {
    if (busyRef.current) {
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    setPackageReset((n) => n + 1)
    setFile(null)
    setFileError(null)
    setOverrides({})
    run.setError(undefined)
    if (!f) return
    if (f.size > MAX_BYTES) return setFileError('This file is larger than 5 MB. Split it and import each part.')
    setFile({ name: f.name, text: await f.text() })
  }

  const setColumn = (role: keyof ImportMapping, value: number | null) =>
    plan && setOverrides({ ...overrides, mapping: { ...plan.mapping, [role]: value } })

  // Opened from the Import button: focus moves to Choose CSV or text file…, Esc closes, and focus goes back to the button.
  const panel = useInlinePanel(true, close)

  return (
    <div ref={panel}>
      <FormPanel title="Import cards" dismiss="Close" onDismiss={close} dismissBusy={busy}>
        <p className="small muted">
          A CSV with question and answer columns (and optionally deck, options and tags columns), or a plain-text note export (.txt) whose header lines name its columns.
        </p>
        {/* The native file field is hidden: a button in the app's style opens its picker. */}
        <div className="row">
          <button
            type="button"
            className="btn small"
            aria-disabled={busy || undefined}
            onClick={() => !busyRef.current && fileInput.current?.click()}
          >
            Choose CSV or text file…
          </button>
          {file && <span className="small">{file.name}</span>}
        </div>
        <input ref={fileInput} type="file" hidden accept=".csv,.tsv,.txt" aria-label="File to import" onChange={(e) => pick(e.target.files?.[0])} />
        <PackageImport includeArchived={defaults.includeArchived} reset={packageReset} onActive={onPackageActive} onBusy={onPackageBusy} onImported={(res, mode, details) => onImported(res, mode, details)} />
        {fileError && <div className="notice bad">{fileError}</div>}
        {file && <ErrorNotice error={preview.error} />}
        {file && plan && <Preview plan={plan} includeArchived={defaults.includeArchived} fallbackDeckId={fallbackDeckId} setFallbackDeckId={setFallbackDeckId} setColumn={setColumn} setHasHeader={(hasHeader) => setOverrides({ ...overrides, hasHeader })} />}
        {file && plan && (
          <>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn" disabled={!plan.toImport || plan.needsFallback || run.busy || preview.loading} onClick={() => run.run('manual')}>
                Import as manual
              </button>
              <button
                className="btn primary"
                disabled={!plan.toImport || plan.needsFallback || run.busy || preview.loading}
                aria-describedby="import-generate-cost"
                onClick={() => run.run('generate')}
              >
                Import &amp; generate checks
              </button>
              {plan.needsFallback && (
                <span className="small muted">{plan.mapping.deck === null ? 'Choose a deck for these cards.' : 'Choose a deck for rows without one.'}</span>
              )}
            </div>
            <p className="small muted">
              <ModelCallNote id="import-generate-cost">{IMPORT_COST_NOTE}</ModelCallNote> Generated checks let the marker grade your answers. Manual cards are
              ready to study now and you rate yourself. Multiple-choice rows are always ready to study and need no checks.
            </p>
            <ErrorNotice error={run.error} />
          </>
        )}
      </FormPanel>
    </div>
  )
}

function columnLabel(c: ImportColumn): string {
  const text = (c.name ?? c.example).replace(/\s+/g, ' ').trim()
  const short = text.length > 30 ? `${text.slice(0, 30)}…` : text
  return `${c.index + 1}${short ? `: ${short}` : ''}${c.metadata ? ' (note metadata)' : ''}`
}

function ColumnSelect({ label, value, columns, optional, onChange }: { label: string; value: number | null; columns: ImportColumn[]; optional?: boolean; onChange: (v: number | null) => void }) {
  return (
    <label className="inline">
      {label}
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}>
        {optional && <option value="">None</option>}
        {columns.map((c) => (
          <option key={c.index} value={c.index}>
            {columnLabel(c)}
          </option>
        ))}
      </select>
    </label>
  )
}

/** "4 cards": every card the import will create. */
function ImportCount({ plan }: { plan: ImportPlan }) {
  return <strong>{plural(plan.toImport, 'card')}</strong>
}

function Preview({
  plan,
  includeArchived,
  fallbackDeckId,
  setFallbackDeckId,
  setColumn,
  setHasHeader
}: {
  plan: ImportPlan
  includeArchived?: boolean
  fallbackDeckId: string | null
  setFallbackDeckId: (id: string | null) => void
  setColumn: (role: keyof ImportMapping, value: number | null) => void
  setHasHeader: (v: boolean) => void
}) {
  const { skipped } = plan
  const skips = [
    skipped.duplicate && plural(skipped.duplicate, 'duplicate'),
    skipped.invalid && `${skipped.invalid.toLocaleString()} invalid`,
    skipped.cloze && `${plural(skipped.cloze, 'cloze row')}: cloze cards aren’t supported`
  ].filter(Boolean)
  const reverseSkipped = plan.skippedCards.reverse
  const tagsMapped = plan.mapping.tags != null
  const showFallback = plan.mapping.deck === null || plan.needsFallback || fallbackDeckId !== null

  return (
    <div style={{ marginTop: 12 }}>
      <div className="toolbar">
        <ColumnSelect label="Question" value={plan.mapping.question} columns={plan.columns} onChange={(v) => setColumn('question', v)} />
        <ColumnSelect label="Answer" value={plan.mapping.answer} columns={plan.columns} onChange={(v) => setColumn('answer', v)} />
        <ColumnSelect label="Deck" value={plan.mapping.deck} columns={plan.columns} optional onChange={(v) => setColumn('deck', v)} />
        <ColumnSelect label="Options" value={plan.mapping.options ?? null} columns={plan.columns} optional onChange={(v) => setColumn('options', v)} />
        <ColumnSelect label="Tags" value={plan.mapping.tags ?? null} columns={plan.columns} optional onChange={(v) => setColumn('tags', v)} />
        {!plan.anki && (
          <label className="inline">
            <input type="checkbox" checked={plan.hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
            First row is a header
          </label>
        )}
      </div>

      {showFallback && (
        <div className="toolbar">
          <span className="small">{plan.mapping.deck === null ? 'Deck for these cards:' : 'Deck for rows without one:'}</span>
          <DeckPicker mode="single" value={fallbackDeckId} onChange={setFallbackDeckId} includeArchived={includeArchived} create placeholder="Choose or create a deck…" />
        </div>
      )}

      <p>
        <ImportCount plan={plan} /> to import
        {skips.length > 0 && <span className="muted"> · Skipped: {skips.join(' · ')}</span>}
        {reverseSkipped > 0 && <span className="muted"> · {plural(reverseSkipped, 'reverse card')} skipped: reverse cards aren’t supported</span>}
      </p>
      {tagsMapped && (
        <p className="small">
          {plural(plan.tags.distinct, 'tag')} to import
          {plan.tags.dropped > 0 && (
            <span className="muted">
              {' '}
              · {plural(plan.tags.dropped, 'tag')} dropped: tags can’t be longer than 40 characters, and a card keeps at most 20
            </span>
          )}
        </p>
      )}
      {plan.invalidLines.length > 0 && (
        <p className="small muted">
          Invalid rows have an empty question or answer, multiple-choice options that break the option rules or don’t include the answer: line{plan.invalidLines.length > 1 ? 's' : ''} {plan.invalidLines.join(', ')}
          {skipped.invalid > plan.invalidLines.length ? ', …' : ''}
        </p>
      )}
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
      {plan.mediaRemoved > 0 && (
        <div className="notice info small">
          {plural(plan.mediaRemoved, 'card')} had images removed: a plain-text export doesn’t include media.
        </div>
      )}
      {plan.shortAnswers > 0 && (
        <div className="notice warn small">
          {plan.shortAnswers === 1 ? '1 answer is' : `${plan.shortAnswers.toLocaleString()} answers are`} 1–2 words. Auto-marking will likely flag{' '}
          {plan.shortAnswers === 1 ? 'it' : 'them'}; importing as manual suits {plan.shortAnswers === 1 ? 'it' : 'them'} better.
        </div>
      )}

      {plan.sample.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Question</th>
              <th>Answer</th>
              <th style={{ width: 160 }}>Deck</th>
              {tagsMapped && <th style={{ width: 160 }}>Tags</th>}
            </tr>
          </thead>
          <tbody>
            {plan.sample.map((c) => (
              <tr key={c.line}>
                <td style={{ whiteSpace: 'pre-wrap' }}>{toPlainText(c.question)}</td>
                <td style={{ whiteSpace: 'pre-wrap' }}>
                  {c.options ? (
                    <>
                      <span className="small muted">Multiple choice: </span>
                      {c.options.map((o, i) => (
                        <span key={i}>
                          {i > 0 && ' · '}
                          {o === c.answer ? <strong>{toPlainText(o)}</strong> : toPlainText(o)}
                        </span>
                      ))}
                    </>
                  ) : (
                    toPlainText(c.answer)
                  )}
                </td>
                <td className="muted" title={c.deckName || undefined}>
                  {c.deckName ? shortPath(c.deckName) : '—'}
                </td>
                {tagsMapped && <td className="muted" style={{ overflowWrap: 'anywhere' }}>{c.tags.length ? c.tags.join(' ') : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
