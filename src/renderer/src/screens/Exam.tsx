import { useEffect, useRef, useState } from 'react'
import type { ExamAnswerReply, ExamDetail } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckPicker } from '../components/DeckPicker'
import { SessionProgress } from '../components/SessionProgress'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useKey } from '../components/keyboard'
import { ConfirmPanel, ErrorNotice, Panel, useAction, useAsync } from '../components/ui'
import {
  autoFinish,
  countdownWarning,
  enterSubmits,
  formatCountdown,
  MAX_LIMIT_MINUTES,
  MAX_QUESTIONS,
  nextUnanswered,
  parseExamSetup,
  remainingMs,
  replyAction,
  resumePosition
} from '../exam'
import { choiceKey } from '../keys'
import { ExamResultsView, PastExamsList } from './ExamResults'

type Phase = { name: 'setup' } | { name: 'running'; exam: ExamDetail; position: number } | { name: 'results'; exam: ExamDetail }

/** Exam mode: setup and past exams, then the running exam, then its results. */
export function ExamScreen({ nav, calibrated }: { nav: Nav; calibrated: boolean }) {
  const [phase, setPhase] = useState<Phase>({ name: 'setup' })
  const [selected, setSelected] = useState<string[]>([])
  const [sizeText, setSizeText] = useState('10')
  const [limitText, setLimitText] = useState('')
  const [invalid, setInvalid] = useState<string | null>(null)
  const past = useAsync(() => (phase.name === 'setup' ? call('exam:list') : Promise.resolve(undefined)), [phase])

  /** A running exam opens at its first unanswered question; a finished one (or one with none left) at its results. */
  const show = async (exam: ExamDetail) => {
    const p = exam.finished_at ? null : resumePosition(exam)
    if (p !== null) return setPhase({ name: 'running', exam, position: p })
    setPhase({ name: 'results', exam: exam.finished_at ? exam : await call('exam:finish', exam.id) })
  }
  const start = useAction(async () => {
    const s = parseExamSetup(sizeText, limitText)
    if (!s.ok) return setInvalid(s.error)
    setInvalid(null)
    await show(await call('exam:start', selected, s.size, s.timeLimitMs))
  })
  const open = useAction(async (id: string) => show(await call('exam:get', id)))
  const back = () => setPhase({ name: 'setup' })

  // Enter starts from setup and leaves the results, when nothing in particular has focus.
  useKey(phase.name !== 'running', (e) => {
    if (keyAction(e) !== 'enter' || !nothingFocused()) return
    e.preventDefault()
    if (phase.name === 'results') back()
    else if (!start.busy) start.run()
  })

  if (phase.name === 'running') return <ExamRun key={phase.exam.id} exam={phase.exam} initialPosition={phase.position} onDone={(exam) => setPhase({ name: 'results', exam })} />
  if (phase.name === 'results') return <ExamResultsView exam={phase.exam} onBack={back} />

  const onFieldKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!start.busy) start.run()
  }

  return (
    <div>
      <h1>Exam</h1>
      {!calibrated && (
        <div className="notice warn">
          The marker isn&apos;t calibrated yet, so an exam that includes free-text cards can&apos;t start. Multiple-choice cards work without it.{' '}
          <button className="btn small" onClick={() => nav({ name: 'calibration' })}>
            Calibrate
          </button>
        </div>
      )}
      <Panel title="New exam">
        <div className="row exam-setup">
          {/* Not a <label>: a click inside the open list would be forwarded to the picker's button. */}
          <div className="exam-field">
            <span>Decks</span>
            <DeckPicker mode="multi" value={selected} onChange={setSelected} />
          </div>
          <label>
            Questions
            <input type="number" min={1} max={MAX_QUESTIONS} value={sizeText} onChange={(e) => setSizeText(e.target.value)} onKeyDown={onFieldKey} />
          </label>
          <label>
            Time limit (minutes)
            <input
              type="number"
              min={1}
              max={MAX_LIMIT_MINUTES}
              value={limitText}
              placeholder="none"
              onChange={(e) => setLimitText(e.target.value)}
              onKeyDown={onFieldKey}
            />
          </label>
        </div>
        <p className="small muted">Leave it on “All decks” to use every active deck. Questions are picked at random, due or not, and your schedule isn&apos;t changed.</p>
        {invalid && <div className="notice bad">{invalid}</div>}
        <ErrorNotice error={start.error} />
        <button className="btn primary" autoFocus disabled={start.busy} onClick={() => start.run()}>
          {start.busy ? 'Starting…' : 'Start exam'}
          {!start.busy && <Kbd>↵</Kbd>}
        </button>
      </Panel>
      <Panel title="Past exams">
        <ErrorNotice error={past.error || open.error} />
        {past.data && <PastExamsList exams={past.data} onOpen={(id) => open.run(id)} />}
      </Panel>
    </div>
  )
}

/** The running exam: one question at a time, no verdicts, ending on the last answer, at the deadline or on request. */
function ExamRun({ exam, initialPosition, onDone }: { exam: ExamDetail; initialPosition: number; onDone: (exam: ExamDetail) => void }) {
  const [position, setPosition] = useState(initialPosition)
  const [answered, setAnswered] = useState(() => exam.questions.map((q) => q.answered))
  const [answer, setAnswer] = useState('')
  const [choice, setChoice] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [markerError, setMarkerError] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  /** True while `exam:finish` runs; the last failure, if finishing failed. */
  const [finishing, setFinishing] = useState(false)
  const [finishError, setFinishError] = useState<{ error: unknown } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const answerRef = useRef<HTMLTextAreaElement>(null)
  const choicesRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const shownAt = useRef(performance.now())
  /** The answer being marked, so finishing can wait for it. */
  const inflight = useRef<Promise<unknown> | null>(null)
  /** Set once the exam is ending; later replies are ignored. */
  const ending = useRef(false)

  const q = exam.questions[position]
  const choices = q.choices
  const left = remainingMs(exam.deadline, now)

  // A fresh question: restart its clock and focus its answer box or options.
  useEffect(() => {
    shownAt.current = performance.now()
    setAnswer('')
    setChoice(null)
    setMarkerError(null)
    ;(choices ? choicesRef.current : answerRef.current)?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position])

  /** Waits for any answer still being marked, so it's in the results, then finishes the exam. */
  const finish = async () => {
    if (ending.current) return
    ending.current = true
    setFinishing(true)
    setFinishError(null)
    try {
      await inflight.current?.catch(() => {})
      onDone(await call('exam:finish', exam.id))
    } catch (e) {
      ending.current = false
      setFinishing(false)
      setFinishError({ error: e })
    }
  }

  // The countdown; at zero the exam ends.
  useEffect(() => {
    if (!exam.deadline) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [exam.deadline])
  useEffect(() => {
    if (autoFinish({ remaining: left, finishing: ending.current, finishFailed: finishError !== null })) void finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left === 0])

  const submit = async () => {
    if (busy || ending.current) return
    const sent = choices ? (choice === null ? null : choices[choice]) : answer.trim() ? answer : null
    if (sent === null) return
    setBusy(true)
    setError(null)
    setMarkerError(null)
    const thinkMs = Math.max(0, Math.round(performance.now() - shownAt.current))
    const p = call('exam:answer', exam.id, position, sent, thinkMs)
    inflight.current = p
    let reply: ExamAnswerReply
    try {
      reply = await p
    } catch (e) {
      if (!ending.current) setError(e)
      return
    } finally {
      inflight.current = null
      setBusy(false)
    }
    if (ending.current) return
    const a = replyAction(reply, answered, position)
    if (a.kind === 'error') return setMarkerError(a.message)
    if (a.kind === 'results') {
      ending.current = true
      return onDone(a.exam)
    }
    setAnswered(answered.map((x, k) => x || k === position))
    if (a.kind === 'finish') return void finish()
    setPosition(a.position)
  }

  const skip = () => {
    const n = nextUnanswered(answered, position)
    if (n !== null && n !== position) setPosition(n)
  }

  // Multiple choice: number keys choose the option at that position and Enter submits.
  useKey(!!choices && !confirmEnd, (e) => {
    const inCard = nothingFocused() || !!panelRef.current?.contains(document.activeElement)
    if (!inCard) return
    const k = choiceKey(e, choices!.length)
    if (k !== null) {
      e.preventDefault()
      if (!busy) setChoice(k)
      return
    }
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (enterSubmits({ confirming: confirmEnd, busy, finishing })) void submit()
  })

  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    // Not while the End-exam confirmation is open: Enter there must not record an answer.
    if (enterSubmits({ confirming: confirmEnd, busy, finishing })) void submit()
  }

  const unanswered = answered.filter((a) => !a).length
  const canSkip = nextUnanswered(answered, position) !== position

  return (
    <div>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Exam</h1>
        {left !== null && (
          <span className={`badge exam-clock ${countdownWarning(left) ? 'warn' : 'info'}`} role="timer" aria-label="Time left">
            {formatCountdown(left)}
          </span>
        )}
      </div>
      <SessionProgress done={answered.length - unanswered} current={position + 1} total={exam.size} label="Exam progress" />
      <div className="panel" ref={panelRef}>
        <div className="question">{q.question}</div>
        {choices ? (
          <div className="mcq-choices" ref={choicesRef} tabIndex={-1} role="radiogroup" aria-label="Options">
            {choices.map((text, k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={choice === k}
                className={`btn mcq-choice${choice === k ? ' chosen' : ''}`}
                disabled={busy}
                onClick={() => setChoice(k)}
              >
                <Kbd>{k + 1}</Kbd>
                {text}
              </button>
            ))}
          </div>
        ) : (
          <textarea
            ref={answerRef}
            style={{ width: '100%', minHeight: 110 }}
            value={answer}
            readOnly={busy}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={onAnswerKey}
            placeholder="Answer from memory… (Shift+↵ for a new line)"
            autoFocus
          />
        )}
        {markerError && (
          <div className="notice bad">
            The marker could not mark this answer: {markerError}. Nothing was recorded. Press ↵ to retry, or skip it for now.
          </div>
        )}
        <ErrorNotice error={error} />
        {finishError && (
          <div className="notice bad">
            The exam could not be finished: {finishError.error instanceof Error ? finishError.error.message : String(finishError.error)}{' '}
            <button className="btn small" disabled={finishing} onClick={() => void finish()}>
              Try again
            </button>
          </div>
        )}
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn primary" disabled={busy || (choices ? choice === null : !answer.trim())} onClick={() => void submit()}>
            {busy ? 'Saving…' : 'Submit'}
            {!busy && <Kbd>↵</Kbd>}
          </button>
          {canSkip && (
            <button className="btn" disabled={busy} onClick={skip}>
              Skip for now
            </button>
          )}
          {choices && <span className="small muted">Press 1–{choices.length} to choose, then ↵</span>}
          <span className="grow" />
          <button className="btn" disabled={busy || finishing} onClick={() => setConfirmEnd(true)}>
            End exam
          </button>
        </div>
        {confirmEnd && (
          <ConfirmPanel
            message={
              unanswered > 0
                ? `End the exam now? ${unanswered} unanswered question${unanswered === 1 ? '' : 's'} will count as wrong.`
                : 'End the exam now?'
            }
            confirmLabel="End exam"
            busy={busy || finishing}
            onCancel={() => setConfirmEnd(false)}
            onConfirm={() => void finish()}
          />
        )}
      </div>
      <p className="small muted">Answers are saved without a verdict. You&apos;ll see how you did at the end.</p>
    </div>
  )
}
