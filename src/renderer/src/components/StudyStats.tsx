import { useEffect, useRef, useState } from 'react'
import type { Deck, StudyStats } from '@shared/types'
import { call } from '../api'
import { addDays, addMonths, monthOf } from '@shared/dates'
import { estimateText, fmtDay, fmtMonth, pct, rollingRetention, shade, visibleWeeks } from '../studyStats'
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

/**
 * Month calendar of due counts. Days from today on are buttons with a roving tab stop:
 * arrows move between days (and across months), Enter/Space selects.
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
  const pendingFocus = useRef(false)
  const gridRef = useRef<HTMLDivElement>(null)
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

  // Move real focus after an arrow press, once the target day is rendered.
  useEffect(() => {
    if (!pendingFocus.current || !focusDate) return
    const el = gridRef.current?.querySelector<HTMLButtonElement>(`button[data-date="${focusDate}"]`)
    if (el) {
      el.focus()
      pendingFocus.current = false
    }
  })

  if (forecast.error) return <ErrorNotice error={forecast.error} />
  if (!f || !month || f.month !== month) return <Panel title="Forecast">Loading…</Panel>

  const today = f.today
  const thisMonth = monthOf(today)
  const byDate = new Map(f.days.map((d) => [d.date, d]))
  const max = Math.max(0, ...f.days.map((d) => d.count))
  const tabStop = focusDate && monthOf(focusDate) === month && focusDate >= today ? focusDate : month === thisMonth ? today : `${month}-01`
  const paths = deckPaths(decks)
  const deckName = (id: string) => paths.get(id) ?? 'Deleted deck'

  const move = (date: string, by: number) => {
    let next = addDays(date, by)
    if (next < today) next = today
    pendingFocus.current = true
    setFocusDate(next)
    if (monthOf(next) !== month) setMonth(monthOf(next))
  }
  const onKey = (e: React.KeyboardEvent, date: string) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (by === undefined) return
    e.preventDefault()
    move(date, by)
  }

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
        </div>
      }
    >
      <div className="cal" ref={gridRef} role="grid" aria-label={`Cards due in ${fmtMonth(month)}`}>
        {WEEKDAYS.map((w) => (
          <div key={w} className="cal-head small muted">
            {w}
          </div>
        ))}
        {visibleWeeks(month, today)
          .flat()
          .map((date, k) => {
            if (!date) return <div key={k} />
            const count = byDate.get(date)?.count ?? 0
            const day = Number(date.slice(8))
            if (date < today)
              return (
                <div key={date} className="cal-day past" aria-hidden>
                  <span className="cal-num">{day}</span>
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
                onClick={() => {
                  setSelected(date)
                  setFocusDate(date)
                }}
                onKeyDown={(e) => onKey(e, date)}
              >
                <span className="cal-num">{day}</span>
                {count > 0 && <span className="cal-count">{count}</span>}
              </button>
            )
          })}
      </div>
      {max === 0 && <p className="small muted">Nothing is due in {fmtMonth(month)}.</p>}

      {selected && monthOf(selected) === month && (
        <div className="cal-detail">
          <div className="spread">
            <strong>
              {fmtDay(selected)}
              {selected === today && ' · today'}
            </strong>
            <span className="muted">
              {sel?.count ? `${sel.count} card${sel.count === 1 ? '' : 's'} · ${estimateText(sel.count, f.perCard)}` : 'No cards due'}
            </span>
          </div>
          {sel?.count ? (
            <div className="small muted">
              {Object.entries(sel.byDeck)
                .sort((a, b) => b[1] - a[1])
                .map(([id, n], i) => (
                  <span key={id} title={deckName(id)}>
                    {i > 0 && ' · '}
                    {shortPath(deckName(id))} {n}
                  </span>
                ))}
            </div>
          ) : null}
          {selected === today ? (
            sel?.count ? (
              <p className="small muted">Today&apos;s cards, overdue included. Cards due later today join once their time comes; Start session studies the ones due now.</p>
            ) : null
          ) : ahead ? (
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => onStudyAhead(selected)}>
                Study ahead: {ahead} card{ahead === 1 ? '' : 's'} · {estimateText(ahead, f.perCard)}
              </button>
              <span className="small muted">Everything due by the end of {fmtDay(selected)}, due-now cards first.</span>
            </div>
          ) : (
            <p className="small muted">Nothing is due by then.</p>
          )}
        </div>
      )}
    </Panel>
  )
}
