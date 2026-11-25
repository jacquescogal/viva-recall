import type { ExamDetail, ExamSummary } from '@shared/types'
import { Kbd } from '../components/keyboard'
import { fmtDate, Panel, VerdictBadge } from '../components/ui'
import { deckLabel, deckTitle } from '../exam'

const fmtLimit = (ms: number | null) => (ms === null ? 'no time limit' : `${Math.round(ms / 60_000)} min limit`)

/** A finished exam: score, when, which decks, and every question against the key. */
export function ExamResultsView({ exam, onBack }: { exam: ExamDetail; onBack: () => void }) {
  const results = exam.results ?? []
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
        <ol className="exam-results">
          {results.map((r) => (
            <li key={r.position}>
              <div className="spread">
                <span className="exam-q">{r.question}</span>
                <VerdictBadge verdict={r.verdict} />
              </div>
              <dl>
                <dt>Your answer</dt>
                <dd className={r.learner_answer === null ? 'muted' : 'answer-text'}>{r.learner_answer ?? 'not answered'}</dd>
                <dt>Correct answer</dt>
                <dd className="answer-text">{r.answer_key}</dd>
                <dt>Reason</dt>
                <dd>{r.reason}</dd>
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
                `${e.score ?? 0} / ${e.size}`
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
