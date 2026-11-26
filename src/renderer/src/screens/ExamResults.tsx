import type { ExamDetail, ExamSummary } from '@shared/types'
import { Kbd } from '../components/keyboard'
import { ErrorNotice, fmtDate, Panel, VerdictBadge } from '../components/ui'
import { deckLabel, deckTitle } from '../exam'

const fmtLimit = (ms: number | null) => (ms === null ? 'no time limit' : `${Math.round(ms / 60_000)} min limit`)

/**
 * A finished exam: score, when, which decks, and every question against the key. Answers that couldn't
 * be marked yet show as "not marked", with `retry` to mark them again on the marking screen.
 */
export function ExamResultsView({
  exam,
  onBack,
  retry
}: {
  exam: ExamDetail
  onBack: () => void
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
            Score <span className="exam-score">{exam.score ?? 0} / {exam.size}</span>
          </>
        }
        actions={
          <button className="btn" autoFocus onClick={onBack}>
            Back<Kbd>↵</Kbd>
          </button>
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
                <span className="exam-q">{r.question}</span>
                <span className="row" style={{ gap: 6, flex: 'none' }}>
                  {r.flagged && <span className="badge warn">⚑ flagged</span>}
                  {r.verdict ? <VerdictBadge verdict={r.verdict} /> : <span className="badge">not marked</span>}
                </span>
              </div>
              <dl>
                <dt>Your answer</dt>
                <dd className={r.learner_answer === null ? 'muted' : 'answer-text'}>{r.learner_answer ?? 'not answered'}</dd>
                <dt>Correct answer</dt>
                <dd className="answer-text">{r.answer_key}</dd>
                <dt>Reason</dt>
                <dd>{r.verdict === null && r.mark_error ? r.mark_error : r.reason}</dd>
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
                `${e.score ?? 0} / ${e.size}${e.unmarked > 0 ? ` · ${e.unmarked} not marked` : ''}`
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
