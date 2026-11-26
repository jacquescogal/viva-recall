import { useEffect, useRef, useState } from 'react'
import type { CheckSet } from '@shared/checkSet'
import type { CardStatus, ChatMessage, QuestionReworkContext, RegressionResult, RepairOption, RepairSession } from '@shared/types'
import { call } from '../api'
import { reworkNotice, reworkSendBlocked, type ReworkNoticeEvent } from '../reworkPane'
import { ErrorNotice, Formatted, useAction } from '../components/ui'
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
export function RepairChat({
  cardId,
  currentChecks,
  onApplied,
  onClose
}: {
  cardId: string
  currentChecks?: CheckSet
  /** Called after an option is applied successfully, with its label and the card's new status. */
  onApplied: (label: string, status: CardStatus) => void
  onClose: () => void
}) {
  const [session, setSession] = useState<RepairSession | null>(null)
  const [text, setText] = useState('')
  const [blocked, setBlocked] = useState<{ index: number; regression: RegressionResult } | null>(null)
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
    onApplied(session!.options?.[index]?.label ?? r.session.applied_action ?? 'fix', r.card.status)
  })

  const messages = (session?.transcript ?? []).filter((m) => !m.content.startsWith('[system]'))
  const busy = open.busy || send.busy

  return (
    <div className="repair">
      <div className="spread">
        <h3 style={{ margin: 0 }}>Fix with assistant</h3>
        <button className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="chat" ref={chatRef}>
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? <Formatted text={m.content.replace(/```options[\s\S]*?```/, '').trim()} /> : m.content}
          </div>
        ))}
        {busy && <div className="msg assistant muted">{open.busy ? 'Looking at this card…' : 'Thinking…'}</div>}
      </div>
      <ErrorNotice error={open.error || send.error || apply.error} />

      {session && !session.closed_at && session.options && (
        <div className="col repair-options">
          {session.options.map((o, i) => (
            <div key={i} className="check">
              <div className="spread">
                <b>{o.label}</b>
                <button className="btn primary small" disabled={apply.busy || busy} onClick={() => apply.run(i, false)}>
                  {apply.busy ? 'Applying…' : 'Apply'}
                </button>
              </div>
              <p className="small">
                <Formatted text={o.explanation} />
              </p>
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
    </div>
  )
}

/**
 * "Fix with assistant" for a multiple-choice draft whose question the generator declined as unclear.
 * Same pane and look as RepairChat, but it works on the unsaved draft: the transcript lives here (it is
 * discarded on close) and the only options are reworded questions, handed back with `onAccept`.
 */
export function QuestionReworkChat({
  context,
  onAccept,
  onClose
}: {
  context: QuestionReworkContext
  /** Called with the reworded question the user chose; the screen puts it in the draft. */
  onAccept: (question: string) => void
  onClose: () => void
}) {
  const [transcript, setTranscript] = useState<ChatMessage[]>([])
  const [options, setOptions] = useState<RepairOption[] | null>(null)
  const [text, setText] = useState('')
  // The user tried to send past the transcript cap; shown instead of the IPC validation error.
  const [tooLong, setTooLong] = useState<string | null>(null)
  const notice = (e: ReworkNoticeEvent) => setTooLong((n) => reworkNotice(n, e))
  const chatRef = useRef<HTMLDivElement>(null)
  const turn = useAction(async (sofar: ChatMessage[]) => {
    const r = await call('repair:reworkQuestion', context, sofar)
    setTranscript(r.transcript)
    setOptions(r.options)
    return true
  })
  useEffect(() => {
    notice({ type: 'reset' })
    turn.run([])
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    chatRef.current?.scrollTo(0, chatRef.current.scrollHeight)
  }, [transcript.length, turn.busy])

  const send = async () => {
    const t = text.trim()
    if (!t || turn.busy) return
    const before = transcript
    notice({ type: 'send', transcript: before })
    if (reworkSendBlocked(before)) return
    setText('')
    setTranscript([...before, { role: 'user', content: t }])
    // On failure, put the message back in the box so the transcript never has an unanswered turn.
    if (await turn.run([...before, { role: 'user', content: t }])) {
      notice({ type: 'sent' })
    } else {
      setTranscript(before)
      setText(t)
    }
  }

  const messages = transcript.filter((m) => !m.content.startsWith('[system]'))
  const started = transcript.length > 0

  return (
    <div className="repair">
      <div className="spread">
        <h3 style={{ margin: 0 }}>Fix with assistant</h3>
        <button className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="chat" ref={chatRef}>
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? <Formatted text={m.content.replace(/```options[\s\S]*?```/, '').trim()} /> : m.content}
          </div>
        ))}
        {turn.busy && <div className="msg assistant muted">{started ? 'Thinking…' : 'Looking at this question…'}</div>}
      </div>
      <ErrorNotice error={turn.error} />
      {tooLong && <div className="notice warn small">{tooLong}</div>}

      {options && !turn.busy && (
        <div className="col repair-options">
          {options.map((o, i) => (
            <div key={i} className="check">
              <div className="spread">
                <b>{o.label}</b>
                <button className="btn primary small" onClick={() => o.new_question && onAccept(o.new_question)}>
                  Use this question
                </button>
              </div>
              <p className="small">
                <Formatted text={o.explanation} />
              </p>
              <p className="small">
                <b>New question:</b> {o.new_question}
              </p>
              <p className="small muted">Replaces the question in your draft; your options stay as they are and nothing is saved</p>
            </div>
          ))}
        </div>
      )}

      {!started && !!turn.error && !turn.busy && (
        <button className="btn small" onClick={() => turn.run([])}>
          Try again
        </button>
      )}
      {started && (
        <form
          className="row"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <input className="grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Say what the question should ask…" />
          <button className="btn" type="submit" disabled={turn.busy || !text.trim()}>
            Send
          </button>
        </form>
      )}
    </div>
  )
}
