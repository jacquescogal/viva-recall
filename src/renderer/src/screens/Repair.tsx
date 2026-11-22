import { useEffect, useRef, useState } from 'react'
import type { CheckSet } from '@shared/checkSet'
import type { RegressionResult, RepairOption, RepairSession } from '@shared/types'
import { call } from '../api'
import { ErrorNotice, Panel, StatusBadge, useAction } from '../components/ui'
import { CheckDiff } from './Appeal'
import { RegressionTable } from './CardDetail'

const ACTION_HINT: Record<RepairOption['action'], string> = {
  correct_answer: 'Changes your answer, then regenerates the checks',
  rewrite_question: 'Changes the question, then regenerates the checks',
  edit_checks: 'Saves new checks and retests the card',
  keep_answer: 'Keeps your answer as written and retests',
  regenerate: 'Generates the checks again',
  manual_marking: 'You rate your own answers for this card'
}

/** "Fix with assistant": a chat that explains why a card is flagged and offers one-click fixes. */
export function RepairChat({ cardId, currentChecks, onChanged, onClose }: { cardId: string; currentChecks?: CheckSet; onChanged: () => void; onClose: () => void }) {
  const [session, setSession] = useState<RepairSession | null>(null)
  const [text, setText] = useState('')
  const [blocked, setBlocked] = useState<{ index: number; regression: RegressionResult } | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const chatRef = useRef<HTMLDivElement>(null)

  const open = useAction(async () => setSession(await call('repair:open', cardId)))
  useEffect(() => {
    open.run()
  }, [cardId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    chatRef.current?.scrollTo(0, chatRef.current.scrollHeight)
  }, [session?.transcript.length])

  const send = useAction(async () => {
    const t = text
    setText('')
    setBlocked(null)
    setSession(await call('repair:send', session!.id, t))
  })
  const apply = useAction(async (index: number, anyway: boolean) => {
    const r = await call('repair:apply', session!.id, index, anyway)
    if (r.status === 'blocked') return setBlocked({ index, regression: r.regression })
    setBlocked(null)
    setSession(r.session)
    setDone(r.card.status)
    onChanged()
  })

  const messages = (session?.transcript ?? []).filter((m) => !m.content.startsWith('[system]'))
  const busy = open.busy || send.busy

  return (
    <Panel title="Fix with assistant" actions={<button className="btn small" onClick={onClose}>Close</button>}>
      <div className="chat" ref={chatRef}>
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? m.content.replace(/```options[\s\S]*?```/, '').trim() : m.content}
          </div>
        ))}
        {busy && <div className="msg assistant muted">{open.busy ? 'Looking at this card…' : 'Thinking…'}</div>}
      </div>
      <ErrorNotice error={open.error || send.error || apply.error} />

      {session && !session.closed_at && session.options && (
        <div className="col" style={{ marginTop: 12 }}>
          {session.options.map((o, i) => (
            <div key={i} className="check">
              <div className="spread">
                <b>{o.label}</b>
                <button className="btn primary small" disabled={apply.busy || busy} onClick={() => apply.run(i, false)}>
                  {apply.busy ? 'Applying…' : 'Apply'}
                </button>
              </div>
              <p className="small">{o.explanation}</p>
              {o.new_question && (
                <p className="small">
                  <b>New question:</b> {o.new_question}
                </p>
              )}
              {o.new_answer && (
                <p className="small">
                  <b>New answer:</b> {o.new_answer}
                </p>
              )}
              {o.check_set && currentChecks && (
                <details>
                  <summary className="small muted">See check changes</summary>
                  <CheckDiff before={currentChecks} after={o.check_set} />
                </details>
              )}
              <p className="small muted">{ACTION_HINT[o.action]}</p>
              {blocked?.index === i && (
                <>
                  <div className="notice bad small">This would change the verdict on answers you&apos;ve already settled:</div>
                  <RegressionTable r={blocked.regression} />
                  <button className="btn danger small" style={{ marginTop: 8 }} disabled={apply.busy} onClick={() => apply.run(i, true)}>
                    Apply anyway
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {session?.closed_at && (
        <div className="notice ok" style={{ marginTop: 12 }}>
          Applied: {session.options?.find((o) => o.action === session.applied_action)?.label ?? session.applied_action}.{' '}
          {done && (
            <>
              Card is now <StatusBadge status={done as never} />
              {(done === 'queued' || done === 'generating') && ' (new checks are being generated; the card is retested automatically)'}
            </>
          )}
        </div>
      )}

      {session && !session.closed_at && (
        <form
          className="row"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault()
            if (text.trim()) send.run()
          }}
        >
          <input className="grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask a question or describe what you want…" />
          <button className="btn" type="submit" disabled={busy || !text.trim()}>
            Send
          </button>
        </form>
      )}
    </Panel>
  )
}
