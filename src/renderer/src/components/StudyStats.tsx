import { useEffect, useRef, useState } from 'react'
import type { Deck, StudyStats } from '@shared/types'
import { call } from '../api'
import { addDays, addMonths, monthDays, monthOf } from '@shared/dates'
import { CALENDAR_ROWS, estimateText, fmtDay, fmtMonth, paddedWeeks, pct, rollingRetention, shade } from '../studyStats'
import { deckPaths, shortPath } from '@shared/deckTree'
import { ErrorNotice, Panel, useAsync } from './ui'

const tz = () => new Date().getTimezoneOffset()

/** A tiny trend line; nulls are gaps. Purely decorative: the figure beside it carries the meaning. */
export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const w = 120
  const h = 28
  const nums = values.filter((v): v is number => v !== null)
  if (nums.length < 2) return null
  const min = Math.min(...nums)
  const max = Math.max(...nums)
  const span = max - min || 1
  const x = (k: number) => (k / (values.length - 1)) * (w - 4) + 2
  const y = (v: number) => h - 3 - ((v - min) / span) * (h - 6)
  const segments: string[] = []
  let cur: string[] = []
  values.forEach((v, k) => {
    if (v === null) {
      if (cur.length) segments.push(cur.join(' '))
      cur = []
    } else cur.push(`${x(k).toFixed(1)},${y(v).toFixed(1)}`)
  })
  if (cur.length) segments.push(cur.join(' '))
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {segments.map((pts, k) =>
        pts.includes(' ') ? (
          <polyline key={k} points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        ) : (
          <circle key={k} cx={pts.split(',')[0]} cy={pts.split(',')[1]} r="1.5" fill="currentColor" />
        )
      )}
    </svg>
  )
}

export function ProgressPanel({ stats }: { stats: StudyStats }) {
  const r = stats.retention
  const m = stats.maturity
  return (
    <Panel title="Progress · last 30 days">
      <div className="stat-row">
        <div className="stat">
          <div className="stat-label">Retention on review cards</div>
          {r.share === null ? (
            <div className="muted">
              Not enough data yet ({r.reviews} of 10 reviews)
            </div>
          ) : (
            <div className="row">
              <span className="stat-value">{pct(r.share)}</span>
              <Sparkline label="Retention over a rolling 7 days, across the last 30 days" values={rollingRetention(r.daily)} />
            </div>
          )}
          {r.reviews > 0 && (
            <div className="small muted">
              {r.reviews} review{r.reviews === 1 ? '' : 's'}
              {r.autoShare !== null && ` · ${pct(r.autoShare)} auto-marked`}
            </div>
          )}
        </div>
        <div className="stat">
          <div className="stat-label">Mature cards (stability ≥ 21 days)</div>
          <div className="row">
            <span className="stat-value">{m.mature}</span>
            <Sparkline label="Mature cards at the end of each day" values={m.daily.map((d) => d.mature)} />
          </div>
          {m.daily.length > 0 && (
            <div className="small muted">
              {signed(m.mature - m.daily[0].mature)} since {fmtDay(m.daily[0].date)}
            </div>
          )}
        </div>
      </div>
    </Panel>
  )
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0')

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/** One calendar cell's content. Every cell has both lines, so every week row is the same height. */
function CellBody({ day, count }: { day: number | null; count?: number }) {
  return (
    <>
      <span className="cal-num">{day ?? '\u00a0'}</span>
      <span className="cal-count">{count ? count : '\u00a0'}</span>
    </>
  )
}

/** Weekday headings and the 6 week rows: the same footprint while loading (null cells) and once loaded. */
function CalendarGrid({
  weeks,
  label,
  busy,
  gridRef,
  cell
}: {
  weeks: (string | null)[][]
  label: string
  busy?: boolean
  gridRef?: React.Ref<HTMLDivElement>
  cell: (date: string) => React.ReactNode
}) {
  return (
    <div className="cal" ref={gridRef} role="grid" aria-label={label} aria-busy={busy || undefined}>
      <div className="cal-week" role="row">
        {WEEKDAYS.map((w) => (
          <div key={w} className="cal-head small muted">
            {w}
          </div>
        ))}
      </div>
      {weeks.map((week, w) => (
        <div key={w} className="cal-week" role="row">
          {week.map((date, k) =>
            date ? (
              cell(date)
            ) : (
              <div key={k} className="cal-day blank" aria-hidden>
                <CellBody day={null} />
              </div>
            )
          )}
        </div>
      ))}
    </div>
  )
}

/** Both labels share one grid cell, so the button is as wide as the longer one in either state. */
function NextDueLabel({ later }: { later: boolean }) {
  return (
    <span className="cal-next-label">
      <span className={later ? undefined : 'off'} aria-hidden={!later || undefined}>
        Next due →
      </span>
      <span className={later ? 'off' : undefined} aria-hidden={later || undefined}>
        Nothing due later
      </span>
    </span>
  )
}

/** Small explanatory text in the day detail: at most two lines, the rest in its tooltip. */
function DetailNote({ text }: { text: string }) {
  return (
    <span className="small muted cal-detail-note" title={text}>
      {text}
    </span>
  )
}

/**
 * The selected day's detail. Every state has the same three fixed-height lines, so the Forecast
 * panel's height never changes; with nothing selected they are blank and hidden from assistive tech.
 */
function DayDetail({ head, decks, action }: { head?: React.ReactNode; decks?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="cal-detail" data-testid="cal-detail" aria-hidden={head === undefined || undefined}>
      <div className="spread cal-detail-head">{head ?? '\u00a0'}</div>
      <div className="small muted cal-detail-decks">{decks ?? '\u00a0'}</div>
      <div className="cal-detail-action">{action}</div>
    </div>
  )
}

const BLANK_WEEKS: null[][] = Array.from({ length: CALENDAR_ROWS }, () => Array<null>(7).fill(null))

/**
 * Month calendar of due counts, always 6 week rows tall, the rows past the month showing the adjacent
 * months' days, muted and inert. The month's days from today on are buttons with a
 * roving tab stop: arrows move between days (and across months), Enter/Space selects.
 * "Next due →" jumps to and selects the next day with cards due and focuses its Study ahead button.
 */
export function ForecastCalendar({
  deckIds,
  decks,
  version,
  onStudyAhead
}: {
  deckIds: string[]
  decks: Deck[]
  version: unknown
  onStudyAhead: (date: string) => void
}) {
  const [month, setMonth] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [focusDate, setFocusDate] = useState<string | null>(null)
  // Where to move real focus once it is rendered: the focused day (arrows) or the study-ahead button (Next due).
  const pendingFocus = useRef<'day' | 'ahead' | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const aheadRef = useRef<HTMLButtonElement>(null)
  const forecast = useAsync(
    () => call('study:forecast', deckIds, month ?? new Date().toISOString().slice(0, 7), tz()),
    [deckIds.join(','), month, version]
  )
  const f = forecast.data

  // Open on the current (local) month once today is known.
  useEffect(() => {
    if (f && !month) {
      setMonth(monthOf(f.today))
      setFocusDate(f.today)
    }
  }, [f, month])

  // Move real focus after an arrow press or a jump, once the target is rendered.
  useEffect(() => {
    if (!pendingFocus.current || !focusDate) return
    const el =
      pendingFocus.current === 'ahead' ? aheadRef.current : gridRef.current?.querySelector<HTMLButtonElement>(`button[data-date="${focusDate}"]`)
    if (el) {
      el.focus()
      pendingFocus.current = null
    }
  })

  if (forecast.error) return <ErrorNotice error={forecast.error} />
  if (!f || !month || f.month !== month)
    return (
      <Panel
        title="Forecast"
        actions={
          <div className="row">
            <button className="btn small" disabled aria-label="Previous month">
              ←
            </button>
            <span className="cal-month">{month ? fmtMonth(month) : '\u00a0'}</span>
            <button className="btn small" disabled aria-label="Next month">
              →
            </button>
            <button className="btn small cal-next-due" disabled>
              <NextDueLabel later />
            </button>
          </div>
        }
      >
        <CalendarGrid weeks={BLANK_WEEKS} label="Loading forecast" busy cell={() => null} />
        <p className="small muted cal-note">Loading…</p>
        <DayDetail />
      </Panel>
    )

  const today = f.today
  const thisMonth = monthOf(today)
  const byDate = new Map(f.days.map((d) => [d.date, d]))
  const max = Math.max(0, ...f.days.map((d) => d.count))
  const tabStop = focusDate && monthOf(focusDate) === month && focusDate >= today ? focusDate : month === thisMonth ? today : `${month}-01`
  const paths = deckPaths(decks)
  const deckName = (id: string) => paths.get(id) ?? 'Deleted deck'
  const nextDue = f.nextDue

  const jump = () => {
    if (!nextDue) return
    pendingFocus.current = 'ahead'
    setSelected(nextDue)
    setFocusDate(nextDue)
    if (monthOf(nextDue) !== month) setMonth(monthOf(nextDue))
  }
  const move = (date: string, by: number) => {
    let next = addDays(date, by)
    if (next < today) next = today
    pendingFocus.current = 'day'
    setFocusDate(next)
    if (monthOf(next) !== month) setMonth(monthOf(next))
  }
  const onKey = (e: React.KeyboardEvent, date: string) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (by === undefined) return
    e.preventDefault()
    move(date, by)
  }
  const choose = (date: string) => {
    setSelected(date)
    setFocusDate(date)
  }
  const after = month === thisMonth ? 'today' : fmtMonth(month)

  const sel = selected ? byDate.get(selected) : undefined
  const ahead = selected ? f.aheadCounts[selected] : undefined

  return (
    <Panel
      title="Forecast"
      actions={
        <div className="row">
          <button className="btn small" disabled={month <= thisMonth} onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
            ←
          </button>
          <span className="cal-month">{fmtMonth(month)}</span>
          <button className="btn small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
            →
          </button>
          {nextDue ? (
            <button className="btn small cal-next-due" onClick={jump} aria-label={`Next due: ${fmtDay(nextDue)}`} title={`Go to ${fmtDay(nextDue)}, the next day with cards due`}>
              <NextDueLabel later />
            </button>
          ) : (
            <button className="btn small cal-next-due" disabled title={`Nothing is due after ${after}`}>
              <NextDueLabel later={false} />
            </button>
          )}
        </div>
      }
    >
      <CalendarGrid
        weeks={paddedWeeks(month, today)}
        label={`Cards due in ${fmtMonth(month)}`}
        gridRef={gridRef}
        cell={(date) => {
          const count = byDate.get(date)?.count ?? 0
          const day = Number(date.slice(8))
          // An adjacent month's day, filling the 6 rows: muted and inert, without a count.
          if (monthOf(date) !== month)
            return (
              <div key={date} className="cal-day out" aria-hidden>
                <CellBody day={day} />
              </div>
            )
          if (date < today)
            return (
              <div key={date} className="cal-day past" aria-hidden>
                <CellBody day={day} />
              </div>
            )
          return (
            <button
              key={date}
              data-date={date}
              className={`cal-day s${shade(count, max)}${date === today ? ' today' : ''}${date === selected ? ' sel' : ''}`}
              tabIndex={date === tabStop ? 0 : -1}
              aria-pressed={date === selected}
              aria-label={`${fmtDay(date)}${date === today ? ', today' : ''}: ${count} due`}
              onClick={() => choose(date)}
              onKeyDown={(e) => onKey(e, date)}
            >
              <CellBody day={day} count={count} />
            </button>
          )
        }}
      />
      <p className="small muted cal-note">{max === 0 ? `Nothing is due in ${fmtMonth(month)}.` : '\u00a0'}</p>

      {selected && monthOf(selected) === month ? (
        <DayDetail
          head={
            <>
              <strong>
                {fmtDay(selected)}
                {selected === today && ' · today'}
              </strong>
              <span className="muted">
                {sel?.count ? `${sel.count} card${sel.count === 1 ? '' : 's'} · ${estimateText(sel.count, f.perCard)}` : 'No cards due'}
              </span>
            </>
          }
          decks={
            sel?.count
              ? Object.entries(sel.byDeck)
                  .sort((a, b) => b[1] - a[1])
                  .map(([id, n], i) => (
                    <span key={id} title={deckName(id)}>
                      {i > 0 && ' · '}
                      {shortPath(deckName(id))} {n}
                    </span>
                  ))
              : null
          }
          action={
            selected === today ? (
              sel?.count ? (
                <DetailNote text="Today's cards, overdue included. Cards due later today join once their time comes; Start session studies the ones due now." />
              ) : null
            ) : ahead ? (
              <>
                <button ref={aheadRef} className="btn" onClick={() => onStudyAhead(selected)}>
                  Study ahead: {ahead} card{ahead === 1 ? '' : 's'} · {estimateText(ahead, f.perCard)}
                </button>
                <DetailNote text={`Everything due by the end of ${fmtDay(selected)}, due-now cards first.`} />
              </>
            ) : (
              <DetailNote text="Nothing is due by then." />
            )
          }
        />
      ) : (
        <DayDetail />
      )}
    </Panel>
  )
}

// ---------- study history ----------

/** Calendar months the heatmap shows: the main process sends every day from the 1st of the oldest through today. */
export const HISTORY_MONTHS = 6

/** The `n` YYYY-MM months ending with today's, oldest first. */
export function historyMonths(today: string, n = HISTORY_MONTHS): string[] {
  return Array.from({ length: n }, (_, k) => addMonths(monthOf(today), k - n + 1))
}

/**
 * A month's heatmap cells in column order (Monday-first week columns of 7): nulls before the 1st,
 * every date, then nulls filling the last column. Its length is the month's week columns × 7.
 */
export function monthCells(month: string): (string | null)[] {
  const dates = monthDays(month)
  const lead = (new Date(`${dates[0]}T00:00:00Z`).getUTCDay() + 6) % 7
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...dates]
  while (cells.length % 7) cells.push(null)
  return cells
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const fmtShortMonth = (month: string) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' })
/** Today's local date in the renderer, for laying out the blocks before the main process answers. */
const localToday = () => new Date(Date.now() - tz() * 60_000).toISOString().slice(0, 10)

/**
 * Review heatmap of the last 6 months as bordered month blocks, current and longest streak, and recall per
 * deck (all reviews) over 30 days. Fixed size: the same blocks while loading, the streak one line, the deck
 * list a fixed-height box.
 */
export function StudyHistoryPanel({ deckIds, decks, version }: { deckIds: string[]; decks: Deck[]; version: unknown }) {
  const history = useAsync(() => call('study:history', deckIds, tz()), [deckIds.join(','), version])
  if (history.error) return <ErrorNotice error={history.error} />
  const h = history.data
  const today = h?.today ?? localToday()
  const counts = new Map(h?.days.map((d) => [d.date, d.count]))
  const max = Math.max(0, ...counts.values())
  const blocks = historyMonths(today).map((month) => ({ month, cells: monthCells(month) }))
  const cols = blocks.reduce((n, b) => n + b.cells.length / 7, 0)
  const paths = deckPaths(decks)
  const deckName = (id: string) => paths.get(id) ?? 'Deleted deck'

  return (
    <Panel title="Study history">
      <div
        className="heat"
        role="group"
        aria-label={`Reviews per day, last ${HISTORY_MONTHS} months`}
        aria-busy={!h || undefined}
        style={{ '--heat-cols': cols, '--heat-blocks': blocks.length } as React.CSSProperties}
      >
        {blocks.map(({ month, cells }) => (
          <div key={month} className="heat-month" role="group" aria-label={fmtMonth(month)} style={{ '--cols': cells.length / 7 } as React.CSSProperties}>
            <div className="heat-label small muted" aria-hidden>
              {fmtShortMonth(month)}
            </div>
            <div className="heat-grid">
              {cells.map((date, k) => {
                if (!date || date > today) return <span key={k} className="heat-day blank" aria-hidden />
                if (!h) return <span key={k} className="heat-day" aria-hidden />
                const count = counts.get(date) ?? 0
                const text = `${fmtDay(date)}: ${plural(count, 'review')}`
                return (
                  <span
                    key={k}
                    role="img"
                    className={`heat-day s${shade(count, max)}${date === today ? ' today' : ''}`}
                    title={text}
                    aria-label={text}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="heat-streak" data-testid="streak">
        {h ? (
          <>
            <span className="muted">Current streak</span> <strong>{plural(h.streak.current, 'day')}</strong>
            <span className="muted"> · Longest</span> <strong>{plural(h.streak.longest, 'day')}</strong>
          </>
        ) : (
          '\u00a0'
        )}
      </div>
      <div className="stat-label">Recall by deck · all reviews, 30 days</div>
      <ul className="heat-decks" aria-label="Recall by deck" aria-busy={!h || undefined}>
        {h && !h.decks.length && <li className="muted">No reviews in the last 30 days</li>}
        {h?.decks.map((d) => (
          <li key={d.deckId} className="spread">
            <span className="heat-deck" title={deckName(d.deckId)}>
              {shortPath(deckName(d.deckId))}
            </span>
            <span>
              {d.share === null ? <span className="muted">not enough data</span> : <strong>{pct(d.share)}</strong>}{' '}
              <span className="muted">({plural(d.reviews, 'review')})</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
