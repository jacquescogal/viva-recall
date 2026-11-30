import { useEffect, useRef, type ReactNode } from 'react'
import { toPlainText } from '@shared/richText'
import { call } from '../api'
import type { Nav } from '../App'
import { Kbd } from '../components/keyboard'
import { ErrorNotice, Panel, useAsync } from '../components/ui'
import { fmtDay, fmtDuration, summarize, type SessionRecord } from '../studyStats'

/**
 * What a finished session achieved, and what's due next. A missed card's link opens its page with Back set to
 * `{ name: 'study', focusMissed: k }`, so coming back shows this summary with that link focused instead of Back.
 */
export function SessionSummaryView({
  session,
  nav,
  onBack,
  actions,
  focusMissed
}: {
  session: SessionRecord
  nav: Nav
  onBack: () => void
  /** More controls beside Back (the Study screen's Undo last answer). */
  actions?: ReactNode
  /** The index of the missed card link to focus when shown (coming back from that card's page). */
  focusMissed?: number
}) {
  const s = summarize(session)
  const missedRef = useRef<HTMLUListElement>(null)
  // Used once, on the summary's first showing.
  const refocus = useRef(focusMissed)
  useEffect(() => {
    const k = refocus.current
    refocus.current = undefined
    if (k === undefined) return
    missedRef.current?.querySelectorAll<HTMLButtonElement>('button.link')[k]?.focus()
  }, [session])
  const next = useAsync(() => call('study:dueNext', session.deckIds, new Date().getTimezoneOffset()), [session])
  const unrated = s.reviewed - s.recalled - s.missed
  const autoTotal = s.verdicts.correct + s.verdicts.wrong + s.verdicts.unsure
  // Cards that left the session from Bury or Suspend; zero counts are left out.
  const setAside = (
    [
      ['Buried', session.buried],
      ['Suspended', session.suspended]
    ] as const
  )
    .filter(([, n]) => !!n)
    .map(([what, n]) => `${what}: ${n}`)
    .join(' · ')

  return (
    <div>
      <h1>Study</h1>
      <Panel
        title={
          <>
            Session complete · {s.reviewed} card{s.reviewed === 1 ? '' : 's'} · {fmtDuration(s.ms)}
            {session.aheadTo && <span className="badge info" style={{ marginLeft: 8 }}>Ahead to {fmtDay(session.aheadTo)}</span>}
          </>
        }
      >
        {s.reviewed > 0 && (
          <div className="summary-bar" role="img" aria-label={`${s.recalled} recalled, ${s.missed} missed`}>
            <span style={{ width: `${(s.recalled / s.reviewed) * 100}%`, background: 'var(--ok)' }} />
            <span style={{ width: `${(s.missed / s.reviewed) * 100}%`, background: 'var(--bad)' }} />
          </div>
        )}
        <p>
          <strong>{s.recalled}</strong> recalled · <strong>{s.missed}</strong> missed
          {unrated > 0 && <span className="muted"> · {unrated} not rated</span>}
        </p>
        {autoTotal > 0 && (
          <p className="small">
            Marker:{' '}
            {(['correct', 'wrong', 'unsure'] as const)
              .filter((v) => s.verdicts[v] > 0)
              .map((v) => `${s.verdicts[v]} ${v}`)
              .join(' · ')}
            {s.wrongBy.length > 0 && (
              <span className="muted"> · wrong because: {s.wrongBy.map(([why, n]) => `${n} ${why}`).join(' · ')}</span>
            )}
          </p>
        )}
        {s.retries > 0 && (
          <p className="small">
            {s.retries} retr{s.retries === 1 ? 'y' : 'ies'} of missed cards (each card is counted once above)
          </p>
        )}
        {setAside && <p className="small">{setAside}</p>}
        {s.disputes > 0 && (
          <p className="small">
            Disputed: {s.disputes} ({s.changed} changed the outcome)
          </p>
        )}

        {s.missedList.length > 0 && (
          <>
            <h3>Missed this time</h3>
            <ul className="missed" ref={missedRef}>
              {s.missedList.map((m, k) => (
                <li key={`${m.cardId}-${k}`}>
                  <button
                    className="link"
                    onClick={() => nav({ name: 'card', id: m.cardId, back: { name: 'study', focusMissed: k } })}
                  >
                    {toPlainText(m.question)}
                  </button>
                  {m.retries > 0 && (
                    <span className="small muted">
                      {' '}
                      · {m.retries} retr{m.retries === 1 ? 'y' : 'ies'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        <ErrorNotice error={next.error} />
        {next.data && (
          <p className="small muted">
            Next due: {next.data.tomorrow} tomorrow · {next.data.week} in the next 7 days
          </p>
        )}
        <div className="row">
          <button className="btn" autoFocus onClick={onBack}>
            Back<Kbd>↵</Kbd>
          </button>
          {actions}
        </div>
      </Panel>
    </div>
  )
}
