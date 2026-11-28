import { useCallback, useEffect, useRef, useState } from 'react'
import { shortPath } from '@shared/deckTree'
import { daysBetween } from '@shared/dates'
import type { Deck, ExamPlan } from '@shared/types'
import { call } from '../api'
import { landOn, nothingFocused } from './keyboard'
import { ErrorNotice, useAction } from './ui'

/** The figures are optimistic (every showing rated Good); said plainly next to them. */
export const OPTIMISM_NOTE = 'Assumes you get every review right, so expect more reviews and lower recall than this.'

const tz = () => new Date().getTimezoneOffset()
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Today's local calendar date, YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/** "Exam in 12 days", "Exam in 1 day", "Exam today" or "Exam was 3 days ago", from the local days left. */
export function examCountdown(daysLeft: number): string {
  if (daysLeft > 0) return `Exam in ${plural(daysLeft, 'day')}`
  if (daysLeft === 0) return 'Exam today'
  return `Exam was ${plural(-daysLeft, 'day')} ago`
}

/** The countdown for a deck's exam date as of `today` (local YYYY-MM-DD). */
export const examCountdownFor = (examDate: string, today: string) => examCountdown(daysBetween(today, examDate))

/** The plan's headline, announced: when the exam is, and whether the deck's new-card limit is on track. */
export function planHeadline(plan: ExamPlan): string {
  const when = `${examCountdown(plan.daysLeft)}.`
  if (plan.status !== 'upcoming') return when
  const limit = plural(plan.currentNewPerDay, 'new card')
  return plan.meetsCurrentLimit
    ? `${when} On track: your limit of ${limit} a day is enough.`
    : `${when} Behind: your limit of ${limit} a day is too low.`
}

const reviews = (n: number) => (n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)))

/** The plan's figures, one sentence each (the optimism note is shown with them, see OPTIMISM_NOTE). */
export function planFigures(plan: ExamPlan): string[] {
  const out = [`${plural(plan.cards, 'card')}, ${plan.unstarted} not started yet.`]
  if (plan.status === 'upcoming') {
    if (!plan.unstarted) out.push('Every card has been started.')
    else if (plan.insideBuffer) out.push(`The exam is within the ${plan.bufferDays}-day buffer: start all ${plan.unstarted} today.`)
    else out.push(`It takes ${plural(plan.neededNewPerDay ?? 0, 'new card')} a day to start them all ${plural(plan.bufferDays, 'day')} before the exam.`)
  }
  if (plan.expectedReviewsPerDay !== null) out.push(`About ${reviews(plan.expectedReviewsPerDay)} reviews a day until the exam.`)
  if (plan.predictedRecall !== null) {
    const pct = `${Math.round(plan.predictedRecall * 100)}%`
    out.push(plan.status === 'upcoming' ? `Predicted recall on exam day: ${pct}.` : `Predicted recall now: ${pct}.`)
  }
  return out
}

/** The suggestion to offer: only when the deck is behind (its limit doesn't meet the plan). On track, none is offered. */
export const offeredLimit = (plan: ExamPlan | null) =>
  plan && plan.meetsCurrentLimit === false && plan.suggestedNewPerDay !== null ? plan.suggestedNewPerDay : null

/**
 * A deck's exam planner, in the deck header's form slot: its exam date (Set date with Enter, Clear), the plan and
 * "Use N new cards a day". The plan costs a few hundred milliseconds on a large deck, so it is asked for only when the
 * panel opens and after the date or limit changes here; a reply to an older request is dropped.
 */
export function ExamPlanner({ deck, path, onDone }: { deck: Deck; path: string; onDone: () => void }) {
  // The panel's own copy of the date, from each reply: the deck list reloads a moment later and must not refetch.
  const [examDate, setExamDate] = useState(deck.exam_date)
  const [draft, setDraft] = useState(deck.exam_date ?? '')
  const [plan, setPlan] = useState<ExamPlan | null>(null)
  const [loading, setLoading] = useState(false)
  const [planError, setPlanError] = useState<unknown>()
  const [notice, setNotice] = useState('')
  const seq = useRef(0)
  const dateField = useRef<HTMLInputElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const focusStatus = useRef(false)
  /** Set once the panel closes: a save or apply still in flight then asks for no plan. */
  const closed = useRef(false)

  const refresh = useCallback(
    async (dated: boolean) => {
      if (closed.current) return
      const n = ++seq.current
      setPlanError(undefined)
      if (!dated) {
        setPlan(null)
        setLoading(false)
        return
      }
      setLoading(true)
      try {
        const p = await call('planner:plan', deck.id, tz())
        if (n === seq.current) setPlan(p)
      } catch (e) {
        if (n === seq.current) setPlanError(e)
      } finally {
        if (n === seq.current) setLoading(false)
      }
    },
    [deck.id]
  )
  // Once when the panel opens (it is keyed by deck); a reply after it closes is dropped.
  useEffect(() => {
    closed.current = false
    void refresh(!!deck.exam_date)
    const requests = seq
    const shut = closed
    return () => {
      shut.current = true
      requests.current++
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const save = useAction(async (date: string | null) => {
    const d = await call('decks:setExamDate', deck.id, date)
    setExamDate(d.exam_date)
    setNotice(date ? '' : 'Exam date cleared.')
    if (!date) {
      setDraft('')
      dateField.current?.focus()
    }
    await refresh(!!d.exam_date)
  })
  const apply = useAction(async () => {
    await call('planner:apply', deck.id, tz())
    setNotice('')
    focusStatus.current = true
    await refresh(true)
  })
  const busy = save.busy || apply.busy
  // After applying the button is gone: the new status (on track) takes focus, unless focus moved on meanwhile.
  useEffect(() => {
    if (!focusStatus.current || loading || !status.current) return
    focusStatus.current = false
    const at = document.activeElement
    if (nothingFocused() || !at?.isConnected || (at instanceof HTMLButtonElement && at.dataset.planApply !== undefined)) landOn(status.current)
  }, [plan, loading])

  const offer = offeredLimit(plan)
  const shown = examDate && plan && !loading ? plan : null
  const text = loading ? '' : shown ? planHeadline(shown) : notice
  const canSet = !!draft && draft !== examDate && !busy
  const id = `exam-planner-${deck.id}`
  return (
    <div className="deck-form deck-options exam-planner" role="group" aria-label={`Exam planner for ${path}`}>
      <span className="small" title={path}>
        Exam planner for “{shortPath(path)}”
      </span>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (canSet) save.run(draft)
        }}
      >
        <label className="small" htmlFor={`${id}-date`}>
          Exam date
        </label>
        <input
          id={`${id}-date`}
          ref={dateField}
          type="date"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-describedby={`${id}-status`}
        />
        <button className="btn small primary" type="submit" aria-disabled={!canSet || undefined}>
          Set date
        </button>
        {examDate && (
          <button className="btn small" type="button" aria-disabled={busy || undefined} onClick={() => !busy && save.run(null)}>
            Clear
          </button>
        )}
      </form>
      <p id={`${id}-status`} className="small" role="status" ref={status}>
        {text}
      </p>
      {examDate && (
        <div className="col exam-plan" aria-busy={loading || undefined}>
          {loading && <p className="small muted">Working out the plan…</p>}
          {shown && (
            <>
              {planFigures(shown).map((line) => (
                <p key={line} className="small">
                  {line}
                </p>
              ))}
              <p className="small muted">{OPTIMISM_NOTE}</p>
            </>
          )}
        </div>
      )}
      {shown && offer !== null && (
        <button className="btn small" data-plan-apply="" aria-disabled={busy || undefined} onClick={() => !busy && apply.run()}>
          Use {plural(offer, 'new card')} a day
        </button>
      )}
      <ErrorNotice error={save.error || apply.error || planError} />
      <div className="row">
        <button className="btn small" type="button" onClick={onDone}>
          Close
        </button>
      </div>
    </div>
  )
}
