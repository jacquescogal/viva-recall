import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'
import type { Band, CardStatus, CheckResult, FixingKind, Verdict, VerdictSubtype } from '@shared/types'
import { parseInline, type Span } from '../inlineFormat'

/** `s` with its first letter capitalised: badges and labels are sentence case ("Not answered", "Multiple choice"). */
export const sentenceCase = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)

/**
 * A card's status when it needs a look: "Queued", "Generating…", "Needs attention", "Failed", or "Fixing…" /
 * "Regenerating…" while a repair assistant fix is processed. Ready is the normal state and shows nothing, apart from
 * a small "Self-marked" badge on a card the learner marks themselves.
 */
export function StatusBadge({ status, manual, fixing }: { status: CardStatus; manual?: boolean; fixing?: FixingKind | null }) {
  if (fixing) return <span className="badge info">{fixing === 'regenerating' ? 'Regenerating…' : 'Fixing…'}</span>
  if (status === 'ready') return manual ? <span className="badge self-marked">Self-marked</span> : null
  const map: Record<Exclude<CardStatus, 'ready'>, [string, string]> = {
    queued: ['info', 'Queued'],
    generating: ['info', 'Generating…'],
    needs_attention: ['bad', 'Needs attention'],
    failed: ['bad', 'Failed']
  }
  const [cls, label] = map[status]
  return (
    <span className={`badge ${cls}`}>
      {status === 'needs_attention' && <span className="bang">!</span>}
      {label}
    </span>
  )
}

export function VerdictBadge({ verdict, subtype }: { verdict: Verdict; subtype?: VerdictSubtype }) {
  const cls = verdict === 'correct' ? 'ok' : verdict === 'wrong' ? 'bad' : 'warn'
  return (
    <span className={`badge ${cls}`}>
      {sentenceCase(verdict)}
      {subtype && subtype !== 'unsure_checks' && subtype !== 'marker_instruction' ? ` · ${subtype.replace('_', ' ')}` : ''}
    </span>
  )
}

const bandColor = (b: Band) => (b === 'yes' ? 'var(--ok)' : b === 'no' ? 'var(--bad)' : 'var(--warn)')

export function Prob({ r }: { r: CheckResult }) {
  return (
    <span className="prob" title={r.band}>
      <span className="bar">
        <span style={{ width: `${Math.round(r.p * 100)}%`, background: bandColor(r.band) }} />
      </span>
      {r.p.toFixed(2)} <span style={{ color: bandColor(r.band) }}>{r.band}</span>
    </span>
  )
}

/**
 * The one way a control that makes a model call says so, shown beside it: what pressing it asks for and how many model
 * calls that is, e.g. "Submitting asks the check generator for this card's checks (one model call per card)." Give it
 * an `id` and point the control's aria-describedby at it, so the cost is read with the control.
 */
export function ModelCallNote({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span id={id} className="small muted model-call-note">
      {children}
    </span>
  )
}

export function ErrorNotice({ error }: { error: unknown }) {
  if (!error) return null
  return <div className="notice bad">{error instanceof Error ? error.message : String(error)}</div>
}

export function Panel({ title, children, actions }: { title?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="panel">
      {(title || actions) && (
        <div className="spread" style={{ marginBottom: 8 }}>
          {title ? <h3 style={{ margin: 0 }}>{title}</h3> : <span />}
          {actions}
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * An inline form or tool panel (the Library's Import, Rename, Move, Study options, Exam planner…): a `.panel` with an
 * h2 title and its dismiss button (Cancel for a form, Close for a tool) at the top right. The panel's own actions
 * (Save, Move…) go at its bottom. `dismissBusy` keeps the dismiss button focusable but inert (aria-disabled).
 */
export function FormPanel({
  title,
  titleTip,
  dismiss,
  onDismiss,
  dismissBusy,
  className,
  children
}: {
  title: ReactNode
  /** The title's tooltip, e.g. a deck's full path when the title shortens it. */
  titleTip?: string
  dismiss: 'Cancel' | 'Close'
  onDismiss: () => void
  dismissBusy?: boolean
  className?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className={`panel form-panel${className ? ` ${className}` : ''}`} aria-labelledby={id}>
      <div className="form-panel-head">
        <h2 id={id} title={titleTip}>
          {title}
        </h2>
        <button type="button" className="btn small" aria-disabled={dismissBusy || undefined} onClick={() => !dismissBusy && onDismiss()}>
          {dismiss}
        </button>
      </div>
      {children}
    </section>
  )
}

/** Load async data with reload + error state. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: unknown; reload: () => void; loading: boolean } {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(true)
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    setLoading(true)
    fn()
      .then((d) => live && (setData(d), setError(undefined)))
      .catch((e) => live && setError(e))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n])
  const reload = useCallback(() => setN((x) => x + 1), [])
  return { data, error, reload, loading }
}

/** Wrap an async action with busy + error state. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const run = async (...a: A): Promise<R | undefined> => {
    setBusy(true)
    setError(undefined)
    try {
      return await fn(...a)
    } catch (e) {
      setError(e)
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, error, setError }
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleString()

/** Inline confirmation: a message, optional typed confirmation, and Cancel / Confirm. */
export function ConfirmPanel({
  message,
  confirmLabel = 'Delete',
  typeToConfirm,
  busy,
  disabled,
  children,
  onConfirm,
  onCancel
}: {
  message: ReactNode
  confirmLabel?: string
  typeToConfirm?: string
  busy?: boolean
  disabled?: boolean
  children?: ReactNode
  onConfirm: () => void
  onCancel: () => void
}) {
  const [typed, setTyped] = useState('')
  const typedOk = !typeToConfirm || typed.trim() === typeToConfirm.trim()
  return (
    <div className="confirm">
      <div>{message}</div>
      {children}
      {typeToConfirm && (
        <label>
          Type “{typeToConfirm}” to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </label>
      )}
      <div className="row">
        <button type="button" className="btn small" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn small danger-solid" onClick={onConfirm} disabled={busy || disabled || !typedOk}>
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </div>
  )
}

function renderSpans(spans: Span[]): ReactNode[] {
  return spans.map((s, i) => {
    if (s.kind === 'text') return s.text
    if (s.kind === 'code') return <code key={i}>{s.text}</code>
    const Tag = s.kind === 'bold' ? 'strong' : 'em'
    return <Tag key={i}>{renderSpans(s.children)}</Tag>
  })
}

/** Agent-written text with inline `**bold**`, `*italic*` and `` `code` `` rendered; everything else stays plain text. */
export function Formatted({ text }: { text: string }) {
  return <>{renderSpans(parseInline(text))}</>
}
