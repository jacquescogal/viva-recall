import { useCallback, useEffect, useRef, useState } from 'react'
import { EVENTS } from '@shared/ipc'
import { toPlainText } from '@shared/richText'
import type { ExamDetail, ExamMarkProgress, ExamResult } from '@shared/types'
import { call, on } from '../api'
import { snippet } from '../exam'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useKey } from './keyboard'
import { SessionProgress } from './SessionProgress'
import { ErrorNotice, sentenceCase, useAction } from './ui'

export type MarkState = 'marking' | 'correct' | 'wrong' | 'unsure' | 'not_answered' | 'failed'

/**
 * Where a question of a submitted exam is in marking: not answered (stored as wrong, but never marked), being
 * marked, its verdict, or failed (unmarked, not marking).
 */
export function markState(r: ExamResult): MarkState {
  if (r.learner_answer === null) return 'not_answered'
  if (r.verdict) return r.verdict
  return r.marking ? 'marking' : 'failed'
}

/** The marking progress line: "Marked 1 of 2 answers · 1 not answered", or "No answers to mark". */
export function markingText(marked: number, answered: number, notAnswered: number): string {
  if (!answered) return 'No answers to mark'
  return `Marked ${marked} of ${answered} answer${answered === 1 ? '' : 's'}${notAnswered ? ` · ${notAnswered} not answered` : ''}`
}

const MARKS: Record<Exclude<MarkState, 'marking'>, { glyph: string; cls: string; label: string }> = {
  correct: { glyph: '✓', cls: 'ok', label: 'correct' },
  wrong: { glyph: '✗', cls: 'bad', label: 'wrong' },
  unsure: { glyph: '?', cls: 'warn', label: 'unsure' },
  not_answered: { glyph: '–', cls: 'muted', label: 'not answered' },
  failed: { glyph: '!', cls: 'bad', label: 'not marked' }
}

/**
 * The marking screen after submit: every question flips from "marking…" to its mark as main reports it
 * (EVENTS.examMarkProgress). Each event re-reads the exam, so a missed event or a reopened screen still
 * shows the current state. Failed answers can be retried; the results open once nothing is marking.
 */
export function ExamMarkingView({ exam: initial, onResults }: { exam: ExamDetail; onResults: (exam: ExamDetail) => void }) {
  const [exam, setExam] = useState(initial)
  const [loadError, setLoadError] = useState<unknown>(null)
  /** Replies are applied in the order they were asked for: an older read never overwrites a newer one. */
  const asked = useRef(0)
  const applied = useRef(0)
  const take = useCallback((e: ExamDetail, n: number) => {
    if (n <= applied.current) return
    applied.current = n
    setExam(e)
  }, [])

  useEffect(() => {
    let live = true
    const refresh = () => {
      const n = ++asked.current
      call('exam:get', initial.id).then(
        (e) => {
          if (!live) return
          setLoadError(null)
          take(e, n)
        },
        (e) => live && setLoadError(e)
      )
    }
    // Subscribe first, then read: a mark that lands in between still shows.
    const off = on(EVENTS.examMarkProgress, (p) => {
      if ((p as ExamMarkProgress).exam_id === initial.id) refresh()
    })
    refresh()
    return () => {
      live = false
      off()
    }
  }, [initial.id, take])

  const retryOne = useAction(async (position: number) => {
    const n = ++asked.current
    take(await call('exam:retryMark', exam.id, position), n)
  })
  const retryAll = useAction(async () => {
    const n = ++asked.current
    take(await call('exam:submit', exam.id), n)
  })

  const results = exam.results ?? []
  const states = results.map(markState)
  const count = (s: MarkState) => states.filter((x) => x === s).length
  const marking = count('marking')
  const failed = count('failed')
  // Only answered questions need marking: unanswered ones are out of the progress (they still score as wrong).
  const answered = results.length - count('not_answered')
  const marked = answered - marking - failed
  const done = marking === 0
  const firstError = results.find((r, k) => states[k] === 'failed' && r.mark_error)?.mark_error

  const resultsButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (done) resultsButton.current?.focus()
  }, [done])
  useKey(done, (e) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter' || !nothingFocused()) return
    e.preventDefault()
    onResults(exam)
  })

  const busy = retryOne.busy || retryAll.busy
  // A retry disables the buttons, and a Retry whose answer gets marked goes away: when it ends with nothing marking
  // and focus was lost that way, focus goes to See results. A Retry still shown (it failed again) keeps it.
  const wasBusy = useRef(false)
  useEffect(() => {
    const at = document.activeElement
    const lost = nothingFocused() || !at?.isConnected || (at instanceof HTMLButtonElement && at.disabled)
    if (wasBusy.current && !busy && done && lost) resultsButton.current?.focus()
    wasBusy.current = busy
  }, [busy, done])
  const tally = (['correct', 'wrong', 'unsure', 'not_answered', 'failed'] as const).filter((s) => s === 'correct' || s === 'wrong' || count(s) > 0)

  return (
    <div>
      {/* Still the Exam screen; this step of it is Marking. */}
      <h1 className="screen-title">Exam</h1>
      <h2 className="screen-subtitle">Marking</h2>
      <SessionProgress done={marked} current={marked} total={answered} label="Marking progress" text={markingText(marked, answered, count('not_answered'))} />
      <div className="panel" aria-busy={!done}>
        <p className="exam-tally" aria-live="polite">
          {tally.map((s) => {
            const label = `${count(s)} ${s === 'failed' ? 'failed' : MARKS[s].label}`
            return (
              <span key={s} className={`exam-tally-item ${MARKS[s].cls}`} role="img" aria-label={label} title={label}>
                {MARKS[s].glyph} {count(s)}
                {/* "– 2" alone could read as minus two. */}
                {s === 'not_answered' && <span className="exam-tally-word"> not answered</span>}
              </span>
            )
          })}
        </p>
        <ol className="exam-marking">
          {results.map((r, k) => {
            const st = states[k]
            return (
              <li key={r.position} className="exam-marking-row">
                <span className="qnav-num">{r.position + 1}</span>
                <span className="exam-marking-q">{snippet(toPlainText(r.question), 90)}</span>
                {st === 'marking' ? (
                  <span className="exam-mark pending">Marking…</span>
                ) : (
                  <span
                    className={`exam-mark settled ${MARKS[st].cls}`}
                    role="img"
                    aria-label={sentenceCase(MARKS[st].label)}
                    title={st === 'failed' ? (r.mark_error ?? sentenceCase(MARKS[st].label)) : sentenceCase(MARKS[st].label)}
                  >
                    {MARKS[st].glyph}
                  </span>
                )}
                {st === 'failed' && (
                  <button className="btn small" disabled={busy} onClick={() => void retryOne.run(r.position)}>
                    Retry
                  </button>
                )}
              </li>
            )
          })}
        </ol>
        {failed > 0 && (
          <div className="notice bad">
            {failed} couldn&apos;t be marked{firstError ? `: ${firstError}` : ''}{' '}
            <button className="btn small" disabled={busy} onClick={() => void retryAll.run()}>
              Retry all failed
            </button>
          </div>
        )}
        <ErrorNotice error={loadError || retryOne.error || retryAll.error} />
        <div className="row" style={{ marginTop: 8 }}>
          <button ref={resultsButton} className="btn primary" disabled={!done} onClick={() => onResults(exam)}>
            See results
            {done && <Kbd>↵</Kbd>}
          </button>
        </div>
      </div>
    </div>
  )
}
