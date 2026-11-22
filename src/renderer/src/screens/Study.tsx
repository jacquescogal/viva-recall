import { useState } from 'react'
import type { Grade, StudyItem } from '@shared/types'
import { call, type Returns } from '../api'
import type { Nav } from '../App'
import { ErrorNotice, Panel, Prob, useAction, useAsync, VerdictBadge } from '../components/ui'
import { AppealScreen } from './Appeal'

const GRADES: [Grade, string][] = [
  [1, 'Again'],
  [2, 'Hard'],
  [3, 'Good'],
  [4, 'Easy']
]

function RateButtons({ onRate, busy }: { onRate: (g: Grade) => void; busy: boolean }) {
  return (
    <div className="row">
      {GRADES.map(([g, l]) => (
        <button key={g} className="btn" disabled={busy} onClick={() => onRate(g)}>
          {l}
        </button>
      ))}
    </div>
  )
}

type Result = Returns<'study:submit'>

export function StudyScreen({ nav, calibrated }: { nav: Nav; calibrated: boolean }) {
  const decks = useAsync(() => call('decks:list'), [])
  const counts = useAsync(() => call('decks:dueCounts'), [])
  const [selected, setSelected] = useState<string[]>([])
  const [queue, setQueue] = useState<StudyItem[] | null>(null)
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [rated, setRated] = useState(false)
  const [appealId, setAppealId] = useState<string | null>(null)

  const start = useAction(async () => {
    const q = await call('study:due', selected.length ? selected : (decks.data ?? []).map((d) => d.id))
    setQueue(q)
    setI(0)
    reset()
  })
  const reset = () => {
    setAnswer('')
    setResult(null)
    setRated(false)
  }
  const item = queue?.[i]
  const next = () => {
    reset()
    setI(i + 1)
  }

  const submit = useAction(async () => {
    const r = await call('study:submit', item!.card.id, answer)
    setResult(r)
    setRated(r.kind === 'marked' && !!r.log)
  })
  const rate = useAction(async (fn: () => Promise<unknown>) => {
    await fn()
    setRated(true)
  })
  const dispute = useAction(async (markId: string) => {
    const a = await call('appeals:open', markId)
    setAppealId(a.id)
  })

  if (appealId) {
    return (
      <AppealScreen
        appealId={appealId}
        onClose={() => {
          setAppealId(null)
          // An appeal on an unsure mark applies the rating itself.
          setRated(true)
        }}
      />
    )
  }

  if (!queue) {
    return (
      <div>
        <h1>Study</h1>
        {!calibrated && (
          <div className="notice warn">
            The marker isn&apos;t calibrated yet, so answers can&apos;t be auto-marked.{' '}
            <button className="btn small" onClick={() => nav({ name: 'calibration' })}>
              Calibrate
            </button>
          </div>
        )}
        <Panel title="Decks">
          {decks.data?.map((d) => (
            <label key={d.id} style={{ flexDirection: 'row', alignItems: 'center', color: 'var(--ink)', fontSize: 14 }}>
              <input
                type="checkbox"
                checked={selected.includes(d.id)}
                onChange={(e) => setSelected(e.target.checked ? [...selected, d.id] : selected.filter((x) => x !== d.id))}
              />
              {d.name} <span className="muted">({counts.data?.[d.id] ?? 0} due)</span>
            </label>
          ))}
          <p className="small muted">Leave all unticked to study every deck.</p>
          <ErrorNotice error={start.error} />
          <button className="btn primary" onClick={() => start.run()}>
            Start session
          </button>
        </Panel>
      </div>
    )
  }

  if (!item) {
    return (
      <div>
        <h1>Study</h1>
        <Panel>
          <p>{queue.length ? `Session complete: ${queue.length} card${queue.length === 1 ? '' : 's'} reviewed.` : 'Nothing is due.'}</p>
          <button className="btn" onClick={() => setQueue(null)}>
            Back
          </button>
        </Panel>
      </div>
    )
  }

  return (
    <div>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Study</h1>
        <span className="muted">
          {i + 1} / {queue.length}
        </span>
      </div>
      <Panel>
        <div className="question">{item.card.question}</div>
        <textarea
          style={{ width: '100%', minHeight: 110 }}
          value={answer}
          disabled={!!result}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Answer from memory…"
          autoFocus
        />
        {!result && (
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" disabled={submit.busy} onClick={() => submit.run()}>
              {submit.busy ? 'Marking…' : 'Submit'}
            </button>
            {item.card.manual_marking && <span className="small muted">Manual marking: you&apos;ll rate yourself.</span>}
          </div>
        )}
        <ErrorNotice error={submit.error} />
      </Panel>

      {result?.kind === 'manual' && (
        <Panel title="Compare with your card">
          <p>{result.answerKey}</p>
          {!rated ? (
            <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:manualRate', item.card.id, g))} />
          ) : (
            <button className="btn primary" onClick={next}>
              Next
            </button>
          )}
        </Panel>
      )}

      {result?.kind === 'marker_error' && (
        <Panel title="The marker could not mark this answer">
          <div className="notice bad">{result.message}</div>
          <p className="small muted">No verdict was recorded. Retry, or rate yourself against your card:</p>
          <p>{item.card.answer}</p>
          {!rated ? (
            <div className="row">
              <button className="btn" disabled={submit.busy} onClick={() => submit.run()}>
                Retry
              </button>
              <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:selfRate', item.card.id, null, g))} />
            </div>
          ) : (
            <button className="btn primary" onClick={next}>
              Next
            </button>
          )}
        </Panel>
      )}

      {result?.kind === 'marked' && (
        <Panel title={<VerdictBadge verdict={result.decision.verdict} subtype={result.decision.subtype} />}>
          {result.decision.verdict === 'correct' && <p>Correct.</p>}
          {result.decision.subtype === 'misconception' && <p>{result.decision.reason}</p>}
          {result.decision.subtype === 'incomplete' && (
            <>
              <p>On the right track, but missing:</p>
              <ul>
                {result.decision.missing.map((g, k) => (
                  <li key={k}>{g.join(' or ')}</li>
                ))}
              </ul>
            </>
          )}
          {result.decision.verdict === 'wrong' && result.decision.subtype !== 'misconception' && result.decision.subtype !== 'incomplete' && (
            <p>{result.decision.reason}</p>
          )}
          {result.decision.verdict === 'unsure' && (
            <>
              <p>The marker wasn&apos;t sure ({result.decision.reason}). No rating has been applied.</p>
              <table>
                <tbody>
                  {Object.entries(result.mark.results)
                    .filter(([, r]) => r.band === 'unsure' || result.decision.subtype === 'marker_instruction')
                    .map(([id, r]) => (
                      <tr key={id}>
                        <td className="mono">{id}</td>
                        <td>
                          <Prob r={r} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </>
          )}
          <details style={{ margin: '8px 0' }}>
            <summary className="small muted">Your card&apos;s answer</summary>
            <p>{result.answerKey}</p>
          </details>
          <ErrorNotice error={rate.error || dispute.error} />
          <div className="row">
            {result.decision.verdict === 'unsure' && !rated && (
              <>
                <span className="small muted">Rate yourself:</span>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:selfRate', item.card.id, result.mark.id, g))} />
                <span className="small muted">or</span>
                <button className="btn" onClick={() => dispute.run(result.mark.id)}>
                  Ask the appeal agent
                </button>
              </>
            )}
            {result.decision.verdict === 'correct' && result.log && rated && (
              <button className="btn" disabled={rate.busy} onClick={() => rate.run(() => call('study:easy', result.log!.id)).then(next)}>
                That was easy
              </button>
            )}
            {result.decision.verdict !== 'unsure' && (
              <button className="btn" onClick={() => dispute.run(result.mark.id)}>
                Dispute
              </button>
            )}
            {rated && (
              <button className="btn primary" onClick={next}>
                Next
              </button>
            )}
          </div>
        </Panel>
      )}
    </div>
  )
}
