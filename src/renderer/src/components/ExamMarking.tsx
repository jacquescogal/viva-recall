import { useCallback, useEffect, useRef, useState } from 'react'
import { EVENTS } from '@shared/ipc'
import type { ExamDetail, ExamMarkProgress, ExamResult } from '@shared/types'
import { call, on } from '../api'
import { snippet } from '../exam'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useKey } from './keyboard'
import { SessionProgress } from './SessionProgress'
import { ErrorNotice, useAction } from './ui'

export type MarkState = 'marking' | 'correct' | 'wrong' | 'unsure' | 'failed'

/** Where a question of a submitted exam is in marking: being marked, its verdict, or failed (unmarked, not marking). */
export function markState(r: ExamResult): MarkState {
  if (r.verdict) return r.verdict
  return r.marking ? 'marking' : 'failed'
}

const MARKS: Record<Exclude<MarkState, 'marking'>, { glyph: string; cls: string }> = {
  correct: { glyph: '✓', cls: 'ok' },
  wrong: { glyph: '✗', cls: 'bad' },
  unsure: { glyph: '?', cls: 'warn' },
  failed: { glyph: '!', cls: 'bad' }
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
  const marked = results.length - marking - failed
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
  const tally = (['correct', 'wrong', 'unsure', 'failed'] as const).filter((s) => s === 'correct' || s === 'wrong' || count(s) > 0)

  return (
    <div>
      <h1>Marking</h1>
      <SessionProgress done={marked} current={marked} total={exam.size} label="Marking progress" text={`${marked} of ${exam.size} marked`} />
      <div className="panel" aria-busy={!done}>
        <p className="exam-tally" aria-live="polite">
          {tally.map((s) => (
            <span key={s} className={`exam-tally-item ${MARKS[s].cls}`} role="img" aria-label={`${count(s)} ${s}`}>
              {MARKS[s].glyph} {count(s)}
            </span>
          ))}
        </p>
        <ol className="exam-marking">
          {results.map((r, k) => {
            const st = states[k]
            return (
              <li key={r.position} className="exam-marking-row">
                <span className="qnav-num">{r.position + 1}</span>
                <span className="exam-marking-q">{snippet(r.question, 90)}</span>
                {st === 'marking' ? (
                  <span className="exam-mark pending">marking…</span>
                ) : (
                  <span
                    className={`exam-mark settled ${MARKS[st].cls}`}
                    role="img"
                    aria-label={st === 'failed' ? 'not marked' : st}
                    title={st === 'failed' ? (r.mark_error ?? undefined) : undefined}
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
