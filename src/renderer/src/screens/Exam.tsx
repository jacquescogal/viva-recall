import { useEffect, useId, useRef, useState } from 'react'
import type { ExamAnswerReply, ExamDetail, ExamQuestion } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { toPlainText } from '@shared/richText'
import { DeckPicker } from '../components/DeckPicker'
import { ExamMarkingView } from '../components/ExamMarking'
import { QuestionNavigator } from '../components/QuestionNavigator'
import { RichText } from '../components/RichText'
import { SessionProgress } from '../components/SessionProgress'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useInlinePanel, useKey } from '../components/keyboard'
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
  resumePosition,
  type ReplyAction,
  snippet,
  submitConfirmText
} from '../exam'
import { choiceKey } from '../keys'
import { AppealScreen } from './Appeal'
import { ExamResultsView, ExamReviewView, PastExamsList } from './ExamResults'

/** `position` null: every question is answered, so the exam opens at its review step. */
type Phase =
  | { name: 'setup' }
  | { name: 'running'; exam: ExamDetail; position: number | null }
  | { name: 'marking'; exam: ExamDetail }
  | { name: 'results'; exam: ExamDetail }
  /** `focusDispute`: back from the appeal chat, so focus goes back to the Dispute button that opened it. */
  | { name: 'review'; exam: ExamDetail; position: number; focusDispute?: boolean }
  | { name: 'appeal'; exam: ExamDetail; position: number; appealId: string }

/**
 * Exam mode: setup and past exams, then the running exam, its marking, then its results, from which its
 * questions can be reviewed again and free-text answers disputed.
 */
export function ExamScreen({ nav, calibrated }: { nav: Nav; calibrated: boolean }) {
  const [phase, setPhase] = useState<Phase>({ name: 'setup' })
  const [selected, setSelected] = useState<string[]>([])
  const [sizeText, setSizeText] = useState('10')
  const [limitText, setLimitText] = useState('')
  const [invalid, setInvalid] = useState<string | null>(null)
  const past = useAsync(() => (phase.name === 'setup' ? call('exam:list') : Promise.resolve(undefined)), [phase])

  /**
   * A running exam opens at its first unanswered question, or its review step when none is left; a finished
   * one at its results, or at the marking screen (marking them) while it has unmarked answers.
   */
  const show = async (exam: ExamDetail) => {
    if (!exam.finished_at) return setPhase({ name: 'running', exam, position: resumePosition(exam) })
    if (exam.unmarked > 0) return setPhase({ name: 'marking', exam: await call('exam:submit', exam.id) })
    setPhase({ name: 'results', exam })
  }
  /** Marks the answers that failed to mark last time, on the marking screen. */
  const retry = useAction(async (id: string) => setPhase({ name: 'marking', exam: await call('exam:submit', id) }))
  const start = useAction(async () => {
    const s = parseExamSetup(sizeText, limitText)
    if (!s.ok) return setInvalid(s.error)
    setInvalid(null)
    await show(await call('exam:start', selected, s.size, s.timeLimitMs))
  })
  const open = useAction(async (id: string) => show(await call('exam:get', id)))
  const back = () => setPhase({ name: 'setup' })
  /** Opens the appeal chat on an exam answer (reusing one still open). */
  const dispute = useAction(async (exam: ExamDetail, position: number) => {
    const a = await call('appeals:openExam', exam.id, position)
    setPhase({ name: 'appeal', exam, position, appealId: a.id })
  })
  /** Back from the appeal chat to the same question, with the exam as the appeal left it and focus on Dispute. */
  const closeAppeal = async (exam: ExamDetail, position: number) => {
    const now = await call('exam:get', exam.id).catch(() => exam)
    setPhase({ name: 'review', exam: now, position, focusDispute: true })
  }

  // Enter starts from setup and leaves the results, when nothing in particular has focus.
  useKey(phase.name === 'setup' || phase.name === 'results', (e) => {
    if (keyAction(e) !== 'enter' || !nothingFocused()) return
    e.preventDefault()
    if (phase.name === 'results') back()
    else if (!start.busy) start.run()
  })

  if (phase.name === 'running')
    return <ExamRun key={phase.exam.id} exam={phase.exam} initialPosition={phase.position} onDone={(exam) => setPhase({ name: 'marking', exam })} />
  if (phase.name === 'marking') return <ExamMarkingView key={phase.exam.id} exam={phase.exam} onResults={(exam) => setPhase({ name: 'results', exam })} />
  if (phase.name === 'results')
    return (
      <ExamResultsView
        exam={phase.exam}
        onBack={back}
        onReview={(position) => setPhase({ name: 'review', exam: phase.exam, position })}
        retry={{ run: () => void retry.run(phase.exam.id), busy: retry.busy, error: retry.error }}
      />
    )
  if (phase.name === 'review')
    return (
      <ExamReviewView
        exam={phase.exam}
        position={phase.position}
        focusDispute={phase.focusDispute}
        onPosition={(position) => {
          dispute.setError(undefined)
          setPhase({ ...phase, position, focusDispute: false })
        }}
        onBack={() => setPhase({ name: 'results', exam: phase.exam })}
        dispute={{ run: (position) => void dispute.run(phase.exam, position), busy: dispute.busy, error: dispute.error }}
      />
    )
  if (phase.name === 'appeal') return <AppealScreen appealId={phase.appealId} onClose={() => void closeAppeal(phase.exam, phase.position)} />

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

/** Local view of a question while the exam runs: answers and flags change as the learner goes. */
type RunQuestion = ExamQuestion

/**
 * The running exam: one question at a time, no verdicts. Answers are only saved (and can be changed)
 * until the exam is submitted from the review step; the countdown submits it directly.
 */
function ExamRun({ exam, initialPosition, onDone }: { exam: ExamDetail; initialPosition: number | null; onDone: (exam: ExamDetail) => void }) {
  const [position, setPosition] = useState(initialPosition ?? 0)
  const [view, setView] = useState<'question' | 'review'>(initialPosition === null ? 'review' : 'question')
  /** Bumped each time a question is shown (also the same one again), to pre-fill and focus it. */
  const [visit, setVisit] = useState(0)
  const [qs, setQs] = useState<RunQuestion[]>(exam.questions)
  const [answer, setAnswer] = useState('')
  const [choice, setChoice] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  /** True while the exam is being submitted; the last failure, if submitting failed. */
  const [finishing, setFinishing] = useState(false)
  const [finishError, setFinishError] = useState<{ error: unknown } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const answerRef = useRef<HTMLTextAreaElement>(null)
  const choicesRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const shownAt = useRef(performance.now())
  /** The answer being saved, so finishing can wait for it. */
  const inflight = useRef<Promise<unknown> | null>(null)
  /** Set once the exam is ending; later replies are ignored. */
  const ending = useRef(false)

  const q = qs[position]
  const choices = view === 'question' ? q.choices : null
  const left = remainingMs(exam.deadline, now)
  const answered = qs.map((x) => x.answered)

  const goTo = (p: number) => {
    setPosition(p)
    setView('question')
    setConfirmSubmit(false)
    setVisit((v) => v + 1)
  }

  // A question shown: restart its clock, pre-fill its saved answer and focus its answer box or options.
  useEffect(() => {
    if (view !== 'question') return
    shownAt.current = performance.now()
    setAnswer(q.choices ? '' : (q.answer ?? ''))
    const k = q.choices && q.answer !== null ? q.choices.indexOf(q.answer) : -1
    setChoice(k >= 0 ? k : null)
    setError(null)
    ;(q.choices ? choicesRef.current : answerRef.current)?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit, view])

  /**
   * Waits for any answer still being saved and saves a changed, non-empty draft on the question shown (time
   * ran out while typing), then submits the exam and shows its marking.
   */
  const finish = async () => {
    if (ending.current) return
    ending.current = true
    setFinishing(true)
    setFinishError(null)
    try {
      await inflight.current?.catch(() => {})
      const d = view === 'question' ? draft() : null
      if (d !== null && d !== q.answer) {
        const thinkMs = Math.max(0, Math.round(performance.now() - shownAt.current))
        // Within the grace window it counts; past it (or on failure) the exam is submitted without it.
        await call('exam:answer', exam.id, position, d, thinkMs).catch(() => {})
      }
      onDone(await call('exam:submit', exam.id))
    } catch (e) {
      ending.current = false
      setFinishing(false)
      setFinishError({ error: e })
    }
  }

  // The countdown; at zero the exam ends, without the review step.
  useEffect(() => {
    if (!exam.deadline) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [exam.deadline])
  useEffect(() => {
    if (autoFinish({ remaining: left, finishing: ending.current, finishFailed: finishError !== null })) void finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left === 0])

  /** Stores `sent` as the answer to the question shown; the reply's next step, or null when it failed or the exam is ending. */
  const store = async (sent: string): Promise<ReplyAction | null> => {
    setBusy(true)
    setError(null)
    const thinkMs = Math.max(0, Math.round(performance.now() - shownAt.current))
    const p = call('exam:answer', exam.id, position, sent, thinkMs)
    inflight.current = p
    let reply: ExamAnswerReply
    try {
      reply = await p
    } catch (e) {
      if (!ending.current) setError(e)
      return null
    } finally {
      inflight.current = null
      setBusy(false)
    }
    if (ending.current) return null
    const a = replyAction(reply, answered, position)
    if (a.kind === 'time_up') {
      void finish()
      return null
    }
    setQs((all) => all.map((x) => (x.position === position ? { ...x, answered: true, answer: sent } : x)))
    return a
  }

  /** What the answer box or options hold; null when empty (an answer can be replaced, not cleared). */
  const draft = (): string | null => (choices ? (choice === null ? null : choices[choice]) : answer.trim() ? answer : null)

  const save = async () => {
    if (busy || ending.current || view !== 'question') return
    const sent = draft()
    if (sent === null) return
    const a = await store(sent)
    if (a?.kind === 'review') setView('review')
    else if (a?.kind === 'next') goTo(a.position)
  }

  /**
   * Leaves the question shown: a changed, non-empty draft is saved first (staying put if that fails), then
   * `then` runs with the answered flags as they are after the save.
   */
  const leave = async (then: (answeredNow: boolean[]) => void) => {
    if (busy || ending.current) return
    const d = view === 'question' ? draft() : null
    if (d !== null && d !== q.answer) {
      if (!(await store(d))) return
      return then(answered.map((x, p) => x || p === position))
    }
    then(answered)
  }

  /** True while a flag is being stored: further toggles are ignored, so a failure can't restore a stale value. */
  const [flagging, setFlagging] = useState(false)
  const flagInflight = useRef(false)
  const toggleFlag = async () => {
    if (flagInflight.current) return
    flagInflight.current = true
    setFlagging(true)
    const flagged = !q.flagged
    const at = position
    const set = (f: boolean) => setQs((all) => all.map((x) => (x.position === at ? { ...x, flagged: f } : x)))
    set(flagged)
    try {
      await call('exam:flag', exam.id, at, flagged)
    } catch (e) {
      set(!flagged)
      setError(e)
    } finally {
      flagInflight.current = false
      setFlagging(false)
    }
  }

  const skip = () =>
    void leave((now) => {
      const n = nextUnanswered(now, position)
      if (n === null) setView('review')
      else if (n !== position) goTo(n)
    })
  const jump = (p: number) => void leave(() => goTo(p))
  const toReview = () => void leave(() => setView('review'))

  // The review step opens with focus on its heading, so a stray Enter can't submit the exam.
  const reviewHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (view === 'review') reviewHeading.current?.focus()
  }, [view])

  // Multiple choice: number keys choose the option at that position and Enter saves.
  useKey(!!choices && !finishing, (e) => {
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
    // A focused button (Skip, Come back to this, Finish) does its own thing on Enter.
    if (document.activeElement instanceof HTMLButtonElement && document.activeElement.getAttribute('role') !== 'radio') return
    e.preventDefault()
    if (enterSubmits({ busy, finishing })) void save()
  })

  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (enterSubmits({ busy, finishing })) void save()
  }

  const unanswered = answered.filter((a) => !a).length
  const flaggedCount = qs.filter((x) => x.flagged).length
  const canSkip = nextUnanswered(answered, position) !== position
  const submitExam = () => {
    if (submitConfirmText(unanswered, flaggedCount) === null) void finish()
    else setConfirmSubmit(true)
  }
  // The confirmation takes focus (its Cancel button, so a second Enter doesn't submit); Esc cancels it and focus
  // goes back to Submit exam, which therefore stays enabled while it is shown.
  const confirmRef = useInlinePanel(view === 'review' && confirmSubmit, () => setConfirmSubmit(false))
  const confirmId = useId()

  const header = (
    <>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Exam</h1>
        {left !== null && (
          <span className={`badge exam-clock ${countdownWarning(left) ? 'warn' : 'info'}`} role="timer" aria-label="Time left">
            {formatCountdown(left)}
          </span>
        )}
      </div>
      <SessionProgress done={qs.length - unanswered} current={position + 1} total={exam.size} label="Exam progress">
        {view === 'question' && !finishing && !finishError ? (
          <QuestionNavigator items={qs} current={position} onJump={jump} />
        ) : (
          <span className="session-progress-text">{finishing || finishError ? 'Submitting' : 'Review'}</span>
        )}
      </SessionProgress>
    </>
  )

  if (finishing || finishError) {
    return (
      <div>
        {header}
        <div className="panel" aria-busy={finishing}>
          {finishing && <p className="muted">Submitting…</p>}
          {finishError && (
            <div className="notice bad">
              The exam could not be finished: {finishError.error instanceof Error ? finishError.error.message : String(finishError.error)}{' '}
              <button className="btn small" disabled={finishing} onClick={() => void finish()}>
                Try again
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (view === 'review') {
    const confirmText = submitConfirmText(unanswered, flaggedCount)
    return (
      <div>
        {header}
        <div className="panel">
          <h3 ref={reviewHeading} tabIndex={-1} className="exam-review-title">
            Review
          </h3>
          <ol className="exam-review">
            {qs.map((x) => (
              <li key={x.position}>
                <button type="button" className="exam-review-row" onClick={() => goTo(x.position)}>
                  <span className="qnav-num">{x.position + 1}</span>
                  <span className="exam-review-main">
                    <span className="exam-review-q">{snippet(toPlainText(x.question), 90)}</span>
                    <span className={`exam-review-a${x.answer === null ? ' muted' : ''}`}>{x.answer === null ? 'No answer' : snippet(x.choices ? toPlainText(x.answer) : x.answer, 90)}</span>
                  </span>
                  {x.flagged && <span className="badge warn">⚑ Flagged</span>}
                  <span className={`badge${x.answered ? ' info' : ''}`}>{x.answered ? 'Answered' : 'Unanswered'}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="btn primary"
              onClick={submitExam}
              aria-expanded={confirmText ? confirmSubmit : undefined}
              aria-controls={confirmSubmit && confirmText ? confirmId : undefined}
            >
              Submit exam
            </button>
            <button className="btn" onClick={() => goTo(position)}>
              Back
            </button>
          </div>
          {confirmSubmit && confirmText && (
            <div ref={confirmRef} id={confirmId}>
              <ConfirmPanel
                message={confirmText}
                confirmLabel="Submit exam"
                busy={finishing}
                onCancel={() => setConfirmSubmit(false)}
                onConfirm={() => void finish()}
              />
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div>
      {header}
      <div className="panel" ref={panelRef}>
        <RichText className="question" text={q.question} />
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
                <RichText inline text={text} />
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
        <ErrorNotice error={error} />
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn primary" disabled={busy || (choices ? choice === null : !answer.trim())} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save'}
            {!busy && <Kbd>↵</Kbd>}
          </button>
          {canSkip && (
            <button className="btn" disabled={busy} onClick={skip}>
              Skip for now
            </button>
          )}
          <button type="button" className={`btn flag-toggle${q.flagged ? ' on' : ''}`} aria-pressed={q.flagged} aria-busy={flagging} onClick={() => void toggleFlag()}>
            <span aria-hidden="true">⚑</span> Come back to this
          </button>
          {choices && <span className="small muted">Press 1–{choices.length} to choose, then ↵</span>}
          <span className="grow" />
          <button className="btn" disabled={busy} onClick={toReview}>
            Finish
          </button>
        </div>
      </div>
    </div>
  )
}
