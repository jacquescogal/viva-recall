import { useEffect, useRef, useState } from 'react'
import type { Grade, StudyItem } from '@shared/types'
import { call, type Returns } from '../api'
import type { Nav } from '../App'
import { ErrorNotice, Panel, Prob, useAction, useAsync, VerdictBadge } from '../components/ui'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { AppealScreen } from './Appeal'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useActionRow, useKey } from '../components/keyboard'
import { RESULT_GUARD_MS } from '../keys'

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
          <Kbd>{g}</Kbd>
        </button>
      ))}
    </div>
  )
}

const KeyHelp = () => <span className="small muted key-help">Press 1–4 to rate, or ← → then ↵</span>

type Result = Returns<'study:submit'>

export function StudyScreen({ nav, calibrated }: { nav: Nav; calibrated: boolean }) {
  const { decks, stats } = useDecks()
  const [selected, setSelected] = useState<string[]>([])
  const [queue, setQueue] = useState<StudyItem[] | null>(null)
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [rated, setRated] = useState(false)
  const [appealId, setAppealId] = useState<string | null>(null)
  const [guardUntil, setGuardUntil] = useState(0)
  const answerRef = useRef<HTMLTextAreaElement>(null)
  // Answer timing: when the current question was shown, and the thinking time sent at submit.
  const shownAt = useRef(0)
  const thinkMs = useRef(0)

  const start = useAction(async () => {
    const q = await call('study:due', selected.length ? selected : (decks ?? []).map((d) => d.id))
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
    thinkMs.current = Math.max(0, Math.round(performance.now() - shownAt.current))
    const r = await call('study:submit', item!.card.id, answer, thinkMs.current)
    setGuardUntil(performance.now() + RESULT_GUARD_MS)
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

  // Ratings from the number keys, wherever rating buttons are shown.
  const rateKey: ((g: Grade) => void) | undefined =
    !item || !result || rated || rate.busy
      ? undefined
      : result.kind === 'manual'
        ? (g) => rate.run(() => call('study:manualRate', item.card.id, g, thinkMs.current))
        : result.kind === 'marker_error'
          ? (g) => rate.run(() => call('study:selfRate', item.card.id, null, g, thinkMs.current))
          : result.decision.verdict === 'unsure'
            ? (g) => rate.run(() => call('study:selfRate', item.card.id, result.mark.id, g, thinkMs.current))
            : undefined
  const rowRef = useActionRow({
    active: !!item && !!result && !appealId,
    guardUntil,
    onRate: rateKey,
    focusKey: `${i}:${result?.kind}:${rated}:${submit.busy}`
  })

  // The clock starts when a card's question is shown.
  useEffect(() => {
    shownAt.current = performance.now()
  }, [queue, i])

  // A fresh answer box for every card.
  useEffect(() => {
    if (item && !result && !appealId) answerRef.current?.focus()
  }, [i, item, result, appealId])

  // Enter starts a session from the deck screen, and leaves the finished screen.
  useKey(!queue || (!!queue && !item), (e) => {
    if (keyAction(e) !== 'enter' || !nothingFocused()) return
    e.preventDefault()
    if (!queue) start.run()
    else setQueue(null)
  })

  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (answer.trim() && !submit.busy && !result) submit.run()
  }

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
          <div className="row">
            <DeckPicker mode="multi" value={selected} onChange={setSelected} showDue />
            <span className="muted small">
              {(selected.length ? selected : (decks ?? []).map((d) => d.id)).reduce((n, id) => n + (stats[id]?.due ?? 0), 0)} due
            </span>
          </div>
          <p className="small muted">Leave it on “All decks” to study every deck.</p>
          <ErrorNotice error={start.error} />
          <button className="btn primary" autoFocus onClick={() => start.run()}>
            Start session<Kbd>↵</Kbd>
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
          <button className="btn" autoFocus onClick={() => setQueue(null)}>
            Back<Kbd>↵</Kbd>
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
          ref={answerRef}
          style={{ width: '100%', minHeight: 110 }}
          value={answer}
          disabled={!!result}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={onAnswerKey}
          placeholder="Answer from memory… (Shift+↵ for a new line)"
          autoFocus
        />
        {!result && (
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" disabled={submit.busy || !answer.trim()} onClick={() => submit.run()}>
              {submit.busy ? 'Marking…' : 'Submit'}
              {!submit.busy && <Kbd>↵</Kbd>}
            </button>
            {item.card.manual_marking && <span className="small muted">Manual marking: you&apos;ll rate yourself.</span>}
          </div>
        )}
        <ErrorNotice error={submit.error} />
      </Panel>

      {result?.kind === 'manual' && (
        <Panel title="Compare with your card">
          <p>{result.answerKey}</p>
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {!rated ? (
              <>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:manualRate', item.card.id, g, thinkMs.current))} />
                <KeyHelp />
              </>
            ) : (
              <NextButton onClick={next} />
            )}
          </div>
        </Panel>
      )}

      {result?.kind === 'marker_error' && (
        <Panel title="The marker could not mark this answer">
          <div className="notice bad">{result.message}</div>
          <p className="small muted">No verdict was recorded. Retry, or rate yourself against your card:</p>
          <p>{item.card.answer}</p>
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {!rated ? (
              <>
                <button className="btn" disabled={submit.busy} onClick={() => submit.run()}>
                  Retry
                </button>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:selfRate', item.card.id, null, g, thinkMs.current))} />
                <KeyHelp />
              </>
            ) : (
              <NextButton onClick={next} />
            )}
          </div>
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
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {result.decision.verdict === 'unsure' && !rated && (
              <>
                <span className="small muted">Rate yourself:</span>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:selfRate', item.card.id, result.mark.id, g, thinkMs.current))} />
                <span className="small muted">or</span>
                <button className="btn" onClick={() => dispute.run(result.mark.id)}>
                  Ask the appeal agent
                </button>
                <KeyHelp />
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
            {rated && <NextButton onClick={next} />}
          </div>
        </Panel>
      )}
    </div>
  )
}

function NextButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn primary" data-default onClick={onClick}>
      Next<Kbd>↵</Kbd>
    </button>
  )
}
