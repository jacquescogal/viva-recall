import { useEffect, useRef } from 'react'
import type { ExamDetail, ExamResult, ExamSummary } from '@shared/types'
import { QuestionNavigator } from '../components/QuestionNavigator'
import { RichText } from '../components/RichText'
import { SessionProgress } from '../components/SessionProgress'
import { isTypingTarget, Kbd, keyAction, landOn, useKey } from '../components/keyboard'
import { ErrorNotice, fmtDate, Panel, VerdictBadge } from '../components/ui'
import { deckLabel, deckTitle } from '../exam'

/** "8 / 10", with "· adjusted" when an appeal changed a verdict. */
export const scoreText = (e: ExamSummary) => `${e.score ?? 0} / ${e.size}${e.adjusted ? ' · adjusted' : ''}`

/** "adjusted" beside a verdict an appeal changed, saying what it was. */
function AdjustedBadge({ r }: { r: ExamResult }) {
  if (!r.adjusted_from) return null
  return (
    <span className="badge info" title={`Was ${r.adjusted_from} before your dispute`}>
      adjusted
    </span>
  )
}

/**
 * A question's mark: "not answered" (muted, as on the marking screen) when it was left unanswered, though it
 * still counts as wrong in the score; "not marked" when its marking failed; otherwise its verdict.
 */
function MarkBadge({ r }: { r: ExamResult }) {
  if (r.learner_answer === null) return <span className="badge muted">not answered</span>
  return r.verdict ? <VerdictBadge verdict={r.verdict} /> : <span className="badge">not marked</span>
}

/**
 * Why a question got its mark (or why marking failed), first letter capitalised, or null when there is nothing to say,
 * so the Reason row is left out rather than shown empty.
 */
export function reasonText(r: Pick<ExamResult, 'verdict' | 'mark_error' | 'reason'>): string | null {
  const text = (r.verdict === null && r.mark_error ? r.mark_error : r.reason).trim()
  return text ? text[0].toUpperCase() + text.slice(1) : null
}

/** The Reason row of a question's facts, when it has one. */
function ReasonRow({ r }: { r: ExamResult }) {
  const text = reasonText(r)
  if (!text) return null
  return (
    <>
      <dt>Reason</dt>
      <dd>{text}</dd>
    </>
  )
}

const fmtLimit = (ms: number | null) => (ms === null ? 'no time limit' : `${Math.round(ms / 60_000)} min limit`)

/**
 * A finished exam: score, when, which decks, and every question against the key. Answers that couldn't
 * be marked yet show as "not marked", with `retry` to mark them again on the marking screen.
 */
export function ExamResultsView({
  exam,
  onBack,
  onReview,
  retry
}: {
  exam: ExamDetail
  onBack: () => void
  /** Opens the review mode at a question (0-based position). */
  onReview?: (position: number) => void
  retry?: { run: () => void; busy: boolean; error: unknown }
}) {
  const results = exam.results ?? []
  const failed = results.find((r) => r.verdict === null)
  return (
    <div>
      <h1>Exam results</h1>
      <Panel
        title={
          <>
            Score <span className="exam-score">{scoreText(exam)}</span>
          </>
        }
        actions={
          <span className="row" style={{ gap: 6 }}>
            {onReview && results.length > 0 && (
              <button className="btn" onClick={() => onReview(0)}>
                Review questions
              </button>
            )}
            <button className="btn" autoFocus onClick={onBack}>
              Back<Kbd>↵</Kbd>
            </button>
          </span>
        }
      >
        <p className="small muted">
          {fmtDate(exam.started_at)} · <span title={deckTitle(exam.decks)}>{deckLabel(exam.decks)}</span> · {fmtLimit(exam.time_limit_ms)}
        </p>
        {failed && (
          <div className="notice bad">
            {exam.unmarked} answer{exam.unmarked === 1 ? '' : 's'} couldn&apos;t be marked{failed.mark_error ? `: ${failed.mark_error}` : ''}{' '}
            {retry && (
              <button className="btn small" disabled={retry.busy} onClick={retry.run}>
                {retry.busy ? 'Marking…' : 'Try again'}
              </button>
            )}
          </div>
        )}
        {retry && <ErrorNotice error={retry.error} />}
        <ol className="exam-results">
          {results.map((r) => (
            <li key={r.position}>
              <div className="spread">
                <RichText inline className="exam-q" text={r.question} />
                <span className="row" style={{ gap: 6, flex: 'none' }}>
                  {r.flagged && <span className="badge warn">⚑ flagged</span>}
                  <AdjustedBadge r={r} />
                  <MarkBadge r={r} />
                </span>
              </div>
              <dl>
                <dt>Your answer</dt>
                <dd className={r.learner_answer === null ? 'muted' : 'answer-text'}>
                  {r.learner_answer === null ? (
                    'not answered'
                  ) : r.choices ? (
                    // A chosen option is card text, so it is drawn formatted like the options themselves.
                    <RichText inline text={r.learner_answer} />
                  ) : (
                    r.learner_answer
                  )}
                </dd>
                <dt>Correct answer</dt>
                <dd>
                  <RichText className="answer-text" text={r.answer_key} />
                </dd>
                <ReasonRow r={r} />
              </dl>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  )
}

/** Past exams, newest first. Finished ones open their results; running ones resume. */
export function PastExamsList({ exams, onOpen }: { exams: ExamSummary[]; onOpen: (id: string) => void }) {
  if (!exams.length) return <p className="small muted">No exams yet.</p>
  return (
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Decks</th>
          <th>Score</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {exams.map((e) => (
          <tr key={e.id}>
            <td>{fmtDate(e.started_at)}</td>
            <td title={deckTitle(e.decks)}>{deckLabel(e.decks)}</td>
            <td>
              {e.finished_at ? (
                `${scoreText(e)}${e.unmarked > 0 ? ` · ${e.unmarked} not marked` : ''}`
              ) : (
                <span className="badge info">
                  in progress · {e.answered} / {e.size} answered
                </span>
              )}
            </td>
            <td style={{ textAlign: 'right' }}>
              <button className="btn small" onClick={() => onOpen(e.id)}>
                {e.finished_at ? 'Open' : 'Resume'}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * The review mode of a finished exam: its questions again, one at a time, with the tracker and navigator,
 * each with the learner's answer, verdict, reason and correct answer. Nothing is editable; a marked
 * free-text answer offers Dispute.
 *
 * Keys: ← / → move to the previous / next question (not in a text field or the question list), Esc goes back to
 * the results. Each question shown takes focus on its heading (a landing spot, see `landOn`), or on Dispute when
 * `focusDispute` is set (back from the appeal chat) and the question still offers it.
 */
export function ExamReviewView({
  exam,
  position,
  onPosition,
  onBack,
  dispute,
  focusDispute = false
}: {
  exam: ExamDetail
  position: number
  onPosition: (position: number) => void
  onBack: () => void
  dispute: { run: (position: number) => void; busy: boolean; error: unknown }
  focusDispute?: boolean
}) {
  const results = exam.results ?? []
  const r = results[position]
  const last = results.length - 1
  const headingRef = useRef<HTMLDivElement>(null)
  const disputeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const d = disputeRef.current
    if (focusDispute && d && !d.disabled) d.focus()
    else if (headingRef.current) landOn(headingRef.current)
  }, [position, focusDispute])

  useKey(!!r, (e) => {
    const at = document.activeElement
    if (isTypingTarget(at) || at?.closest('[role="listbox"]')) return
    const a = keyAction(e)
    if (a === 'escape') {
      e.preventDefault()
      onBack()
    } else if (a === 'left' || a === 'right') {
      e.preventDefault()
      const to = position + (a === 'left' ? -1 : 1)
      if (to >= 0 && to <= last) onPosition(to)
    }
  })

  if (!r) return null
  return (
    <div>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Exam review</h1>
        <span className="row" style={{ gap: 6 }}>
          <span className="exam-review-score">Score {scoreText(exam)}</span>
          <button className="btn" onClick={onBack}>
            Back to results<Kbd>Esc</Kbd>
          </button>
        </span>
      </div>
      {/* Reviewing, the bar shows how far through the questions this is, not how many were answered. */}
      <SessionProgress done={position + 1} current={position + 1} total={exam.size} label="Exam progress">
        <QuestionNavigator items={results} current={position} onJump={onPosition} />
      </SessionProgress>
      <div className="panel exam-reviewed">
        <div className="spread">
          <div ref={headingRef} className="question" role="heading" aria-level={2}>
            <RichText inline text={r.question} />
          </div>
          <span className="row" style={{ gap: 6, flex: 'none' }}>
            {r.flagged && <span className="badge warn">⚑ flagged</span>}
            <AdjustedBadge r={r} />
            <MarkBadge r={r} />
          </span>
        </div>
        {r.choices ? (
          <div className="mcq-choices" role="list" aria-label="Options">
            {r.choices.map((text, k) => {
              const chosen = text === r.learner_answer
              const correct = text === r.answer_key
              return (
                <button
                  key={k}
                  type="button"
                  role="listitem"
                  disabled
                  className={`btn mcq-choice${correct ? ' correct' : chosen ? ' wrong' : ''}${chosen ? ' chosen' : ''}`}
                >
                  <RichText inline text={text} />
                  {chosen && <span className="small"> · your answer</span>}
                  {correct && <span className="small"> · correct answer</span>}
                </button>
              )
            })}
          </div>
        ) : null}
        <dl className="exam-reviewed-facts">
          {/* Multiple choice shows the chosen option above, unless there is none. */}
          {(!r.choices || r.learner_answer === null) && (
            <>
              <dt>Your answer</dt>
              <dd className={r.learner_answer === null ? 'muted' : 'answer-text'}>{r.learner_answer ?? 'not answered'}</dd>
            </>
          )}
          <dt>Correct answer</dt>
          <dd>
            <RichText className="answer-text" text={r.answer_key} />
          </dd>
          <ReasonRow r={r} />
          {r.adjusted_from && (
            <>
              <dt>Before dispute</dt>
              <dd>
                <VerdictBadge verdict={r.adjusted_from} />
              </dd>
            </>
          )}
        </dl>
        <ErrorNotice error={dispute.error} />
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn" disabled={position === 0} onClick={() => onPosition(position - 1)}>
            Previous<Kbd>←</Kbd>
          </button>
          <button className="btn" disabled={position === last} onClick={() => onPosition(position + 1)}>
            Next<Kbd>→</Kbd>
          </button>
          {r.disputable && (
            <button ref={disputeRef} className="btn" disabled={dispute.busy} onClick={() => dispute.run(r.position)}>
              {dispute.busy ? 'Opening…' : 'Dispute'}
            </button>
          )}
          {r.kind === 'mcq' && <span className="small muted">Multiple-choice answers are marked by the option chosen, so they can&apos;t be disputed.</span>}
        </div>
      </div>
    </div>
  )
}
