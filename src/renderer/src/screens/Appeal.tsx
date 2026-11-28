import { useEffect, useRef, useState } from 'react'
import type { CheckSet } from '@shared/checkSet'
import type { AppealRow, LeechOutcome, RegressionResult } from '@shared/types'
import { call } from '../api'
import { ErrorNotice, Formatted, Panel, Prob, useAction, useAsync, VerdictBadge } from '../components/ui'
import { RichText } from '../components/RichText'
import { RegressionTable } from './CardDetail'
import { CONFIRM_HINT, Kbd, keyAction, useKey } from '../components/keyboard'

type Flat = Record<string, { kind: string; text: string }>
function flatten(cs: CheckSet): Flat {
  const out: Flat = {}
  const add = (kind: string, c: { id: string; instructions: string; criteria: { true: string; false: string } }) =>
    (out[c.id] = { kind, text: `${c.instructions}\n  yes: ${c.criteria.true}\n  no: ${c.criteria.false}` })
  cs.key_points.forEach((c) => add('key point', c))
  cs.misconceptions.forEach((c) => add('misconception', c))
  cs.off_target.forEach((c) => add('off-target', c))
  out.__rule = { kind: 'rule', text: JSON.stringify(cs.rule) }
  return out
}

export function CheckDiff({ before, after }: { before: CheckSet; after: CheckSet }) {
  const a = flatten(before)
  const b = flatten(after)
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])]
  const changes = ids.filter((id) => a[id]?.text !== b[id]?.text)
  if (!changes.length) return <p className="muted small">No check changes.</p>
  return (
    <div className="col">
      {changes.map((id) => (
        <div key={id} className="check">
          <div className="mono">
            {id === '__rule' ? 'rule' : id} · {!a[id] ? 'added' : !b[id] ? 'removed' : 'changed'} {b[id]?.kind ?? a[id]?.kind}
          </div>
          {a[id] && (
            <pre className="small" style={{ color: 'var(--bad)' }}>
              − {a[id].text}
            </pre>
          )}
          {b[id] && (
            <pre className="small" style={{ color: 'var(--ok)' }}>
              + {b[id].text}
            </pre>
          )}
        </div>
      ))}
    </div>
  )
}

const FIX_LABEL: Record<string, string> = {
  learner_wrong: 'Your answer falls short: no change',
  marker_misjudged: 'The marker misjudged a clear check: override this mark',
  paraphrase_rejected: 'A valid paraphrase was rejected: broaden a check',
  unanticipated_answer: 'A valid answer nobody anticipated: add an alternative check',
  confusing_check: 'A check is confusing: split or rewrite it',
  ambiguous_question: 'The question was ambiguous: rewrite it',
  answer_key_wrong: 'Your answer key was wrong: update it and regenerate'
}

/**
 * `onClose` gets the leech outcome of a confirm made here (see `LeechOutcome`), or nothing when none was confirmed.
 */
export function AppealScreen({ appealId, onClose: close }: { appealId: string; onClose: (leech?: LeechOutcome) => void }) {
  const confirmed = useRef<LeechOutcome | undefined>(undefined)
  const onClose = () => close(confirmed.current)
  const [appeal, setAppeal] = useState<AppealRow | null>(null)
  const [gate, setGate] = useState<RegressionResult | null>(null)
  const [blocked, setBlocked] = useState<RegressionResult | null>(null)
  const [proposalErrors, setProposalErrors] = useState<string[]>([])
  const [text, setText] = useState('')
  const chatRef = useRef<HTMLDivElement>(null)
  const replyRef = useRef<HTMLInputElement>(null)

  const loaded = useAsync(() => call('appeals:get', appealId), [appealId])
  useEffect(() => {
    if (loaded.data) setAppeal(loaded.data)
  }, [loaded.data])
  const context = useAsync(() => call('appeals:context', appealId), [appealId])

  useEffect(() => {
    chatRef.current?.scrollTo(0, chatRef.current.scrollHeight)
  }, [appeal?.transcript.length])

  const send = useAction(async () => {
    const t = text
    setText('')
    setBlocked(null)
    const turn = await call('appeals:send', appealId, t)
    setAppeal(turn.appeal)
    setGate(turn.gate)
    setProposalErrors(turn.proposalErrors)
  })
  const confirm = useAction(async (saveAnyway: boolean) => {
    const r = await call('appeals:confirm', appealId, saveAnyway)
    if (r.blocked) setBlocked(r.blocked)
    else {
      confirmed.current = { becameLeech: r.becameLeech, leechSuspended: r.leechSuspended }
      setAppeal(r.appeal)
    }
  })

  // Type straight away: the reply box has focus on open and after each reply.
  const ready = !!appeal
  useEffect(() => {
    if (ready && !send.busy) replyRef.current?.focus()
  }, [ready, send.busy])

  const canConfirm = !!appeal?.proposal && !appeal.closed_at && !confirm.busy && !(gate && !gate.passed)
  // Capture phase so ⌘/Ctrl+Enter in the reply box confirms instead of sending the reply.
  useKey(
    true,
    (e) => {
      const a = keyAction(e)
      if (a === 'escape') {
        e.preventDefault()
        onClose()
      } else if (a === 'confirm') {
        e.preventDefault()
        e.stopPropagation()
        if (canConfirm) confirm.run(false)
      }
    },
    { capture: true }
  )

  if (loaded.error) return <ErrorNotice error={loaded.error} />
  if (!appeal) return null
  const closed = !!appeal.closed_at
  const p = appeal.proposal
  const m = context.data?.mark

  return (
    <div>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Dispute a mark</h1>
        <button className="btn" onClick={onClose}>
          {closed ? 'Done' : 'Close (keep open)'}
          <Kbd>Esc</Kbd>
        </button>
      </div>
      {context.data?.card && m && (
        <Panel>
          {context.data.shown ? (
            // The answer was given to another wording: show it, then the card's question its checks were written for.
            <div className="appeal-questions">
              <div className="muted small">
                Question you were shown ({context.data.shown.kind === 'reworded' ? 'a reworded question' : "a rewording or an earlier wording of your card's question"})
              </div>
              <RichText className="question" text={context.data.shown.text} />
              <div className="muted small">Your card&apos;s question</div>
              <RichText className="question" text={context.data.card.question} />
            </div>
          ) : (
            <RichText className="question" text={context.data.card.question} />
          )}
          <div className="grid2">
            <div>
              <div className="muted small">Your card&apos;s answer</div>
              <RichText className="answer-text" text={context.data.card.answer} />
            </div>
            <div>
              <div className="muted small">{m.source === 'exam' ? 'Your exam answer' : 'Your answer this time'}</div>
              <p>{m.learner_answer}</p>
              <VerdictBadge verdict={m.verdict} subtype={m.subtype} /> <span className="small muted">{m.reason}</span>
            </div>
          </div>
          <details>
            <summary className="small muted">Check results</summary>
            <table>
              <tbody>
                {Object.entries(m.results).map(([id, r]) => (
                  <tr key={id}>
                    <td className="mono">{id}</td>
                    <td>
                      <Prob r={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Panel>
      )}

      <Panel>
        <div className="chat" ref={chatRef}>
          {appeal.transcript.length === 0 && <p className="muted">Explain why you think the mark is wrong.</p>}
          {appeal.transcript.map((msg, i) => {
            const sys = msg.content.startsWith('[system]')
            const agent = msg.role === 'assistant'
            const shown = agent ? msg.content.replace(/```proposal[\s\S]*?```/, '').trim() : msg.content
            return (
              <div key={i} className={`msg ${sys ? 'system' : msg.role}`}>
                {sys ? 'Proposal checked against the regression bank and sent back for revision.' : !shown ? '(proposal below)' : agent ? <Formatted text={shown} /> : shown}
              </div>
            )
          })}
          {send.busy && <div className="msg assistant muted">Thinking…</div>}
        </div>
        <ErrorNotice error={send.error} />
        {!closed && (
          <form
            className="row"
            style={{ marginTop: 10 }}
            onSubmit={(e) => {
              e.preventDefault()
              if (text.trim()) send.run()
            }}
          >
            <input ref={replyRef} className="grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={p ? 'Reject the proposal and keep talking…' : 'Your reply…'} />
            <button className="btn" type="submit" disabled={send.busy || !text.trim()}>
              Send<Kbd>↵</Kbd>
            </button>
          </form>
        )}
      </Panel>

      {proposalErrors.length > 0 && (
        <div className="notice warn small">The agent&apos;s proposal was malformed: {proposalErrors.join('; ')}. Reply to ask it to try again.</div>
      )}

      {p && (
        <Panel title={closed ? 'Applied outcome' : 'Proposed outcome'}>
          <p>
            <span className="badge info">{p.fix_type}</span> {FIX_LABEL[p.fix_type]}
          </p>
          <p>
            Verdict for this answer: <VerdictBadge verdict={p.final_verdict} />
          </p>
          <p className="formatted">
            <Formatted text={p.explanation} />
          </p>
          {p.new_question && (
            <p>
              <b>New question:</b> {p.new_question}
            </p>
          )}
          {p.new_answer && (
            <p>
              <b>New answer key:</b> {p.new_answer}
            </p>
          )}
          {p.check_set && context.data?.old && <CheckDiff before={context.data.old.json} after={p.check_set} />}
          {gate && (
            <>
              <h3>Regression bank {gate.passed ? '✓ passed' : '✗ failed'}</h3>
              <RegressionTable r={gate} />
            </>
          )}
          {blocked && (
            <>
              <div className="notice bad">The edit now fails the regression bank.</div>
              <RegressionTable r={blocked} />
            </>
          )}
          <ErrorNotice error={confirm.error} />
          {!closed && (
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn primary" disabled={confirm.busy || (!!gate && !gate.passed)} onClick={() => confirm.run(false)}>
                Confirm<Kbd>{CONFIRM_HINT}</Kbd>
              </button>
              {((gate && !gate.passed) || blocked) && (
                <button className="btn danger" disabled={confirm.busy} onClick={() => confirm.run(true)}>
                  Save anyway
                </button>
              )}
              <span className="small muted">Nothing changes until you confirm. To reject, reply above.</span>
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
