import { StrictMode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Forecast, StudyHistory } from '@shared/types'
import { addDays, addMonths, monthDays, monthOf } from '@shared/dates'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { deck } from '../testing/fixtures'
import { fmtDay, fmtMonth } from '../studyStats'
import { ForecastCalendar, SELECT_DAY_HINT, StudyHistoryPanel, historyMonths, monthCells } from './StudyStats'

const TODAY = '2026-11-23'

/** What main's study:forecast returns for `month`, given the count due on each local date. */
function forecastFor(due: Record<string, number>, month: string, step: string | null = null): Forecast {
  const dates = monthDays(month)
  let running = 0
  for (const [d, n] of Object.entries(due)) if (d < dates[0]) running += n
  const aheadCounts: Record<string, number> = {}
  const days = dates.map((date) => {
    const count = due[date] ?? 0
    running += count
    aheadCounts[date] = running
    const byDeck: Record<string, number> = count ? { 'deck-1': count } : {}
    return { date, count, byDeck }
  })
  // Like main: step from the selected day in this month, else from today, else from the month's start.
  const after = step && monthOf(step) === month && step >= TODAY ? step : month <= monthOf(TODAY) ? TODAY : `${month}-00`
  const later = Object.keys(due)
    .filter((d) => d > after)
    .sort()
  return { today: TODAY, month, days, aheadCounts, nextDue: later[0] ?? null, perCard: { ms: 45_000, estimated: true }, todayHeldBack: { new: 0, review: 0 } }
}

function mount(due: Record<string, number>, onStudyAhead = vi.fn()) {
  const api = stubApi({ 'study:forecast': (_ids, month, _tz, step) => forecastFor(due, month, step) })
  render(
    <StrictMode>
      <ForecastCalendar deckIds={[]} decks={[deck()]} version={0} onStudyAhead={onStudyAhead} />
    </StrictMode>
  )
  return { api, onStudyAhead }
}

const calendar = (month: string) => screen.findByRole('grid', { name: `Cards due in ${fmtMonth(month)}` })

/** Week rows below the weekday headings, each with its 7 cells. */
function weekRows(grid: HTMLElement) {
  const [head, ...weeks] = within(grid).getAllByRole('row')
  expect(head.children).toHaveLength(7)
  for (const w of weeks) expect(w.children).toHaveLength(7)
  return weeks
}

describe('ForecastCalendar', () => {
  it('always lays out 6 week rows, for 4-, 5- and 6-week months alike', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2 })
    // November from the 23rd: 2 visible weeks, then 4 rows of December days.
    const nov = weekRows(await calendar('2026-11'))
    expect(nov).toHaveLength(6)
    expect(nov.slice(2).every((w) => w.querySelectorAll('button').length === 0)).toBe(true)
    expect(nov.flatMap((w) => [...w.children]).some((c) => c.classList.contains('blank'))).toBe(false)

    // December 2026 spans 5 weeks, February 2027 4, August 2027 6.
    const spans: Record<string, number> = { '2026-12': 5, '2027-02': 4, '2027-08': 6 }
    let month = '2026-11'
    while (month < '2027-08') {
      await user.click(screen.getByRole('button', { name: 'Next month' }))
      month = addMonths(month, 1)
      const weeks = weekRows(await calendar(month))
      expect(weeks).toHaveLength(6)
      if (spans[month]) {
        const withDays = weeks.filter((w) => w.querySelector('button')).length
        expect(withDays).toBe(spans[month])
      }
    }
  })

  it('fills the rows past the month with the adjacent months\' days, muted and inert', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2, '2026-12-08': 4 })
    const nov = weekRows(await calendar('2026-11'))
    const cells = nov.flatMap((w) => [...w.children]) as HTMLElement[]
    const nums = cells.map((c) => c.querySelector('.cal-num')?.textContent)
    // 23 Nov – 6 Dec, then 7 Dec – 3 Jan.
    expect(nums.slice(0, 9)).toEqual(['23', '24', '25', '26', '27', '28', '29', '30', '1'])
    expect(nums[41]).toBe('3')
    const out = cells.filter((c) => c.classList.contains('out'))
    expect(out).toHaveLength(42 - 8)
    for (const c of out) {
      expect(c.tagName).toBe('DIV')
      expect(c.getAttribute('aria-hidden')).toBe('true')
      // No due count, even on a December day with cards due.
      expect(c.querySelector('.cal-count')?.textContent).toBe('\u00a0')
    }
    // Clicking one selects nothing and stays on November.
    await user.click(out[8])
    await settle()
    expect(screen.getByTestId('cal-detail').textContent?.trim()).toBe(SELECT_DAY_HINT)
    expect(screen.getByText(fmtMonth('2026-11'))).toBeTruthy()
    expect(within(await calendar('2026-11')).queryByRole('button', { pressed: true })).toBeNull()
  })

  it('ArrowRight from the month\'s last day moves focus to the next month\'s first day, not a muted cell', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2 })
    const nov = await calendar('2026-11')
    within(nov).getByRole('button', { name: /30 Nov|Nov 30/ }).focus()
    await user.keyboard('{ArrowRight}')
    const dec = await calendar('2026-12')
    const first = dec.querySelector<HTMLButtonElement>('button[data-date="2026-12-01"]')
    expect(first).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(first))
    expect(first?.tabIndex).toBe(0)
  })

  it('keeps the header and 6 rows while a month loads', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    stubApi({
      'study:forecast': async (_ids, month) => {
        if (month === '2026-12') await gate
        return forecastFor({ [TODAY]: 2 }, month)
      }
    })
    render(<ForecastCalendar deckIds={[]} decks={[deck()]} version={0} onStudyAhead={vi.fn()} />)
    await calendar('2026-11')
    await user.click(screen.getByRole('button', { name: 'Next month' }))

    const loading = await screen.findByRole('grid', { name: 'Loading forecast' })
    expect(loading.getAttribute('aria-busy')).toBe('true')
    expect(weekRows(loading)).toHaveLength(6)
    expect(screen.getByRole('heading', { name: 'Forecast' })).toBeTruthy()
    expect(screen.getByText(fmtMonth('2026-12'))).toBeTruthy()
    // Same header controls and detail area as once loaded.
    expect((screen.getByRole('button', { name: 'Next due →' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('cal-detail').children).toHaveLength(3)

    release()
    expect(weekRows(await calendar('2026-12'))).toHaveLength(6)
  })

  it('"Next due" jumps months ahead, selects the day and focuses its Study ahead button', async () => {
    const user = userEvent.setup()
    const { onStudyAhead } = mount({ [TODAY]: 2, '2027-02-18': 3 })
    await calendar('2026-11')

    // Keyboard only: focus the control and press Enter.
    screen.getByRole('button', { name: /^Next due/ }).focus()
    await user.keyboard('{Enter}')

    const feb = await calendar('2027-02')
    const day = within(feb).getByRole('button', { name: /18 Feb|Feb 18/ })
    expect(day.getAttribute('aria-pressed')).toBe('true')
    const ahead = screen.getByRole('button', { name: /^Study ahead: 5 cards/ })
    await waitFor(() => expect(document.activeElement).toBe(ahead))

    await user.keyboard('{Enter}')
    expect(onStudyAhead).toHaveBeenCalledWith('2027-02-18')
  })

  it('"Next due" pressed again steps on to the following due day, within the month and across months', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2, '2026-11-24': 1, '2026-11-26': 3, '2026-12-03': 2, '2027-01-10': 1 })
    const pressed = async (month: string, day: RegExp) => {
      const grid = await calendar(month)
      await waitFor(() => expect(within(grid).getByRole('button', { name: day }).getAttribute('aria-pressed')).toBe('true'))
    }
    const next = async () => user.click(await screen.findByRole('button', { name: /^Next due/ }))
    await calendar('2026-11')
    await next()
    await pressed('2026-11', /\b(24 Nov|Nov 24):/)
    await next()
    await pressed('2026-11', /\b(26 Nov|Nov 26):/)
    await next()
    await pressed('2026-12', /\b(3 Dec|Dec 3):/)
    await next()
    await pressed('2027-01', /\b(10 Jan|Jan 10):/)
    expect(await screen.findByRole('button', { name: 'Nothing due later' })).toBeTruthy()
  })

  it('"Next due" steps from a day the user picked, not from today', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2, '2026-11-24': 1, '2026-11-26': 3 })
    const nov = await calendar('2026-11')
    await user.click(within(nov).getByRole('button', { name: /25 Nov|Nov 25/ }))
    await user.click(await screen.findByRole('button', { name: /^Next due: .*26/ }))
    await waitFor(() => expect(within(nov).getByRole('button', { name: /26 Nov|Nov 26/ }).getAttribute('aria-pressed')).toBe('true'))
  })

  it('choosing the jumped-to day again only keeps it selected', async () => {
    const user = userEvent.setup()
    const { onStudyAhead } = mount({ [TODAY]: 2, '2027-02-18': 3 })
    await calendar('2026-11')
    await user.click(screen.getByRole('button', { name: /^Next due/ }))
    const day = within(await calendar('2027-02')).getByRole('button', { name: /18 Feb|Feb 18/ })
    await user.click(day)
    await user.click(day)
    await settle()
    expect(onStudyAhead).not.toHaveBeenCalled()
    expect(day.getAttribute('aria-pressed')).toBe('true')
  })

  it('a plain day click still only selects it', async () => {
    const user = userEvent.setup()
    const { onStudyAhead } = mount({ [TODAY]: 2, '2026-11-26': 1 })
    const nov = await calendar('2026-11')
    await user.click(within(nov).getByRole('button', { name: /26 Nov|Nov 26/ }))
    await user.click(within(nov).getByRole('button', { name: /26 Nov|Nov 26/ }))
    expect(onStudyAhead).not.toHaveBeenCalled()
  })

  it('always shows the day detail area, with the same lines whether or not a day is selected', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2, '2026-11-26': 1 })
    const nov = await calendar('2026-11')
    const lines = () => [...screen.getByTestId('cal-detail').children].map((c) => c.className)
    const empty = lines()
    expect(empty).toHaveLength(3)
    // Nothing selected: the space is kept, saying what to do.
    expect(screen.getByTestId('cal-detail').textContent?.trim()).toBe(SELECT_DAY_HINT)
    await user.click(within(nov).getByRole('button', { name: /26 Nov|Nov 26/ }))
    expect(lines()).toEqual(empty)
    await user.click(within(nov).getByRole('button', { name: /today/ }))
    expect(lines()).toEqual(empty)
  })

  it('is disabled with a clear label when nothing is due later', async () => {
    const user = userEvent.setup()
    mount({ [TODAY]: 2, '2026-12-03': 1 })
    await calendar('2026-11')
    await user.click(screen.getByRole('button', { name: /^Next due/ }))
    await calendar('2026-12')
    // Nothing after 3 December, the day it jumped to and selected.
    const none = (await screen.findByRole('button', { name: 'Nothing due later' })) as HTMLButtonElement
    expect(none.disabled).toBe(true)
    expect(none.title).toBe(`Nothing is due after ${fmtDay('2026-12-03')}`)
    // Both labels are always laid out (one hidden), so the button keeps one width.
    expect(none.textContent).toContain('Next due →')
    expect(screen.queryByRole('button', { name: /^Next due/ })).toBeNull()
  })

  it('keeps focus on the month buttons: through loading, and onto Next month when Previous disables', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    stubApi({
      'study:forecast': async (_ids, month) => {
        if (month === '2026-12') await gate
        return forecastFor({ [TODAY]: 2 }, month)
      }
    })
    render(<ForecastCalendar deckIds={[]} decks={[deck()]} version={0} onStudyAhead={vi.fn()} />)
    await calendar('2026-11')
    const next = screen.getByRole('button', { name: 'Next month' }) as HTMLButtonElement
    next.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('grid', { name: 'Loading forecast' })
    // Still usable while December loads: a second press goes on to January.
    expect(next.disabled).toBe(false)
    expect(document.activeElement).toBe(next)
    await user.keyboard('{Enter}')
    release()
    await calendar('2027-01')
    expect(document.activeElement).toBe(next)

    const prev = screen.getByRole('button', { name: 'Previous month' }) as HTMLButtonElement
    prev.focus()
    await user.keyboard('{Enter}')
    await calendar('2026-12')
    expect(document.activeElement).toBe(prev)
    await user.keyboard('{Enter}')
    await calendar('2026-11')
    expect(prev.disabled).toBe(true)
    expect(document.activeElement).toBe(next)
  })

  it('"Next due" to a day with nothing to study ahead focuses the day', async () => {
    const user = userEvent.setup()
    // aheadCounts left empty: the jumped-to day offers no Study ahead button.
    stubApi({ 'study:forecast': (_ids, month) => ({ ...forecastFor({ [TODAY]: 2, '2026-12-08': 4 }, month), aheadCounts: {} }) })
    render(<ForecastCalendar deckIds={[]} decks={[deck()]} version={0} onStudyAhead={vi.fn()} />)
    await calendar('2026-11')
    screen.getByRole('button', { name: /^Next due/ }).focus()
    await user.keyboard('{Enter}')
    const dec = await calendar('2026-12')
    const day = dec.querySelector<HTMLButtonElement>('button[data-date="2026-12-08"]')
    await waitFor(() => expect(document.activeElement).toBe(day))
  })

  it("says today's held-back cards in its cell label and day detail; other days keep their due counts", async () => {
    const user = userEvent.setup()
    stubApi({
      'study:forecast': (_ids, month, _tz, step) => ({
        ...forecastFor({ [TODAY]: 500, '2026-11-24': 400 }, month, step),
        todayHeldBack: { new: 470, review: 0 }
      })
    })
    render(<ForecastCalendar deckIds={[]} decks={[deck()]} version={0} onStudyAhead={vi.fn()} />)
    const nov = await calendar('2026-11')
    const today = within(nov).getByRole('button', { name: /today/ })
    expect(today.getAttribute('aria-label')).toBe(`${fmtDay(TODAY)}, today: 500 due, 470 held back by daily limits`)
    expect(today.title).toBe('500 due, 470 held back by daily limits')
    expect(today.querySelector('.cal-count')?.textContent).toBe('500')
    const tomorrow = within(nov).getByRole('button', { name: `${fmtDay('2026-11-24')}: 400 due` })
    expect(tomorrow.hasAttribute('title')).toBe(false)

    const lines = () => [...screen.getByTestId('cal-detail').children].map((c) => c.className)
    const empty = lines()
    await user.click(today)
    const detail = screen.getByTestId('cal-detail')
    expect(detail.textContent).toContain('500 cards')
    expect(detail.textContent).toContain('470 held back by daily limits.')
    expect(lines()).toEqual(empty)
    await user.click(tomorrow)
    expect(screen.getByTestId('cal-detail').textContent).not.toContain('held back')
  })

  it('is disabled from the current month when only today has cards', async () => {
    mount({ [TODAY]: 2 })
    await calendar('2026-11')
    expect((screen.getByRole('button', { name: 'Nothing due later' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

/** What main's study:history returns: every day from 1 June through today (Monday 23 Nov). */
function historyOf(counts: Record<string, number>, over: Partial<StudyHistory> = {}): StudyHistory {
  const days: StudyHistory['days'] = []
  for (let d = '2026-06-01'; d <= TODAY; d = addDays(d, 1)) days.push({ date: d, count: counts[d] ?? 0 })
  return { today: TODAY, days, streak: { current: 0, longest: 0 }, decks: [], ...over }
}

describe('history month helpers', () => {
  it('lists the current month and the 5 before it, oldest first, across a year end', () => {
    expect(historyMonths(TODAY)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'])
    expect(historyMonths('2027-02-03')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'])
  })

  it('lays a month out in Monday-first week columns, padded before the 1st and after the last day', () => {
    // June 2026 starts on a Monday: 30 days, 5 columns, 5 blanks at the end.
    const jun = monthCells('2026-06')
    expect(jun).toHaveLength(5 * 7)
    expect(jun[0]).toBe('2026-06-01')
    expect(jun.filter(Boolean)).toHaveLength(30)
    expect(jun.slice(30).every((c) => c === null)).toBe(true)
    // November 2026 starts on a Sunday: 6 blanks, then the 1st in the last row of the first column.
    const nov = monthCells('2026-11')
    expect(nov).toHaveLength(6 * 7)
    expect(nov.slice(0, 6).every((c) => c === null)).toBe(true)
    expect(nov[6]).toBe('2026-11-01')
    expect(nov.filter(Boolean)).toHaveLength(30)
    // February 2027 starts on a Monday: exactly 4 full columns.
    expect(monthCells('2027-02')).toEqual(monthDays('2027-02'))
  })
})

describe('StudyHistoryPanel', () => {
  const bio = deck({ id: 'bio', name: 'Biology' })
  const chem = deck({ id: 'chem', name: 'Chemistry' })
  const MONTHS = ['June 2026', 'July 2026', 'August 2026', 'September 2026', 'October 2026', 'November 2026']
  const COLS = [5, 5, 6, 5, 5, 6] // week columns of Jun–Nov 2026

  function mountHistory(h: StudyHistory | (() => Promise<StudyHistory>)) {
    const api = stubApi({ 'study:history': typeof h === 'function' ? h : () => h })
    render(
      <StrictMode>
        <StudyHistoryPanel deckIds={['bio']} decks={[bio, chem]} version={0} />
      </StrictMode>
    )
    return api
  }
  const heatmap = () => screen.getByRole('group', { name: 'Reviews per day, last 6 months' })
  const blocks = () => within(heatmap()).getAllByRole('group')
  const cellsOf = (block: HTMLElement) => [...block.querySelectorAll('.heat-day')]
  const footprint = () => blocks().map((b) => cellsOf(b).length)

  it('shows one labelled block per month with one cell per day, shaded by count, today outlined', async () => {
    const api = mountHistory(
      historyOf(
        { [TODAY]: 5, '2026-11-20': 1, '2026-08-03': 3, '2026-06-01': 2 },
        {
          streak: { current: 5, longest: 12 },
          decks: [
            { deckId: 'bio', reviews: 20, recalled: 16, share: 0.8 },
            { deckId: 'chem', reviews: 6, recalled: 6, share: null }
          ]
        }
      )
    )
    const today = await screen.findByRole('img', { name: /: 5 reviews$/ })
    expect(api.callsTo('study:history')[0]).toEqual([['bio'], new Date().getTimezoneOffset()])
    expect(blocks().map((b) => b.getAttribute('aria-label'))).toEqual(MONTHS)
    expect(blocks().map((b) => b.querySelector('.heat-label')?.textContent)).toEqual(
      ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((m) =>
        new Date(`${m}-01T12:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' })
      )
    )
    expect(footprint()).toEqual(COLS.map((c) => c * 7))
    const days = blocks().map((b) => within(b).queryAllByRole('img').length)
    expect(days).toEqual([30, 31, 31, 30, 31, 23]) // November up to today
    // June starts on a Monday: its 1st is the block's first cell.
    expect(cellsOf(blocks()[0])[0].getAttribute('aria-label')).toBe(`${fmtDay('2026-06-01')}: 2 reviews`)
    // November starts on a Sunday: six blanks first; 24–30 Nov are blank too.
    const nov = cellsOf(blocks()[5])
    expect(nov.slice(0, 6).every((c) => c.classList.contains('blank'))).toBe(true)
    expect(nov[6].getAttribute('aria-label')).toBe(`${fmtDay('2026-11-01')}: 0 reviews`)
    expect(nov.slice(6 + 23).every((c) => c.classList.contains('blank'))).toBe(true)

    expect(today.getAttribute('title')).toBe(`${fmtDay(TODAY)}: 5 reviews`)
    expect(today.className).toContain('s4')
    expect(today.className).toContain('today')
    expect(heatmap().querySelectorAll('.today')).toHaveLength(1)
    const one = screen.getByRole('img', { name: `${fmtDay('2026-11-20')}: 1 review` })
    expect(one.className).toContain('s1')
    expect(screen.getByRole('img', { name: `${fmtDay('2026-11-19')}: 0 reviews` }).className).toContain('s0')

    expect(screen.getByTestId('streak').textContent).toBe('Current streak 5 days · Longest 12 days')
    expect(screen.getByText('Recall by deck · all reviews, 30 days')).toBeTruthy()
    const rows = within(screen.getByRole('list', { name: 'Recall by deck' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['Biology80% (20 reviews)', 'ChemistryNot enough data (6 reviews)'])
  })

  it('hovering a day shows its date and count', async () => {
    const user = userEvent.setup()
    mountHistory(historyOf({ '2026-08-03': 3 }))
    const day = await screen.findByRole('img', { name: `${fmtDay('2026-08-03')}: 3 reviews` })
    await user.hover(day)
    expect(day.title).toBe(`${fmtDay('2026-08-03')}: 3 reviews`)
  })

  it('shows the same blocks while loading, and says so when no deck has reviews', async () => {
    // Before main answers, the blocks come from the renderer's own today.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`))
    try {
      let resolve!: (h: StudyHistory) => void
      mountHistory(() => new Promise<StudyHistory>((r) => (resolve = r)))
      await settle()
      expect(heatmap().getAttribute('aria-busy')).toBe('true')
      expect(blocks().map((b) => b.getAttribute('aria-label'))).toEqual(MONTHS)
      expect(footprint()).toEqual(COLS.map((c) => c * 7))
      expect(within(heatmap()).queryAllByRole('img')).toHaveLength(0)
      // Not a Tab stop until loaded.
      expect(heatmap().querySelectorAll('[tabindex]')).toHaveLength(0)
      expect(screen.getByTestId('streak').textContent?.trim()).toBe('')
      expect(screen.getByRole('list', { name: 'Recall by deck' })).toBeTruthy()
      resolve(historyOf({}, { streak: { current: 1, longest: 1 } }))
      await waitFor(() => expect(heatmap().getAttribute('aria-busy')).toBeNull())
      expect(footprint()).toEqual(COLS.map((c) => c * 7))
      expect(screen.getByTestId('streak').textContent).toBe('Current streak 1 day · Longest 1 day')
      expect(screen.getByRole('listitem').textContent).toBe('No reviews in the last 30 days')
    } finally {
      vi.useRealTimers()
    }
  })
  it('is one Tab stop whose arrows follow the layout (← → a week, ↑ ↓ a day), with Home, End and a detail line', async () => {
    const user = userEvent.setup()
    render(<button>Before</button>)
    mountHistory(historyOf({ [TODAY]: 5, '2026-11-22': 3, '2026-11-16': 1 }))
    const today = await screen.findByRole('img', { name: `${fmtDay(TODAY)}: 5 reviews` })
    const detail = () => screen.getByTestId('heat-detail')
    // Nothing focused yet: the line keeps its space, blank.
    expect(detail().textContent).toBe('\u00a0')
    const focusable = within(heatmap()).getAllByRole('img').filter((c) => c.tabIndex === 0)
    expect(focusable).toEqual([today])

    screen.getByRole('button', { name: 'Before' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(today)
    expect(detail().textContent).toBe(`${fmtDay(TODAY)}: 5 reviews`)

    // Weeks are columns: ↑ is the previous day (Sunday 22nd, bottom of the previous column), ← the previous week.
    await user.keyboard('{ArrowUp}')
    const prev = screen.getByRole('img', { name: `${fmtDay('2026-11-22')}: 3 reviews` })
    expect(document.activeElement).toBe(prev)
    expect(prev.tabIndex).toBe(0)
    expect(today.tabIndex).toBe(-1)
    expect(detail().textContent).toBe(`${fmtDay('2026-11-22')}: 3 reviews`)

    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement?.getAttribute('data-date')).toBe('2026-11-15')
    await user.keyboard('{ArrowRight}{ArrowRight}')
    // A week after the 22nd is past today: stops on today.
    expect(document.activeElement).toBe(today)
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(today)
    await user.keyboard('{Home}')
    expect(document.activeElement?.getAttribute('data-date')).toBe('2026-06-01')
    await user.keyboard('{ArrowUp}{ArrowLeft}')
    expect(document.activeElement?.getAttribute('data-date')).toBe('2026-06-01')
    expect(detail().textContent).toBe(`${fmtDay('2026-06-01')}: 0 reviews`)
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement?.getAttribute('data-date')).toBe('2026-06-02')
    await user.keyboard('{End}')
    expect(document.activeElement).toBe(today)

    // One Tab stop: Tab leaves the heatmap.
    await user.tab()
    expect(heatmap().contains(document.activeElement)).toBe(false)
  })

  it('clicking a day shows it in the detail line and moves the highlight to it', async () => {
    const user = userEvent.setup()
    mountHistory(historyOf({ '2026-08-03': 3, '2026-09-10': 1 }))
    const aug = await screen.findByRole('img', { name: `${fmtDay('2026-08-03')}: 3 reviews` })
    await user.click(aug)
    expect(screen.getByTestId('heat-detail').textContent).toBe(`${fmtDay('2026-08-03')}: 3 reviews`)
    // A mouse click gives no :focus-visible ring, so the chosen day carries its own highlight.
    expect(aug.classList.contains('sel')).toBe(true)
    const sep = screen.getByRole('img', { name: `${fmtDay('2026-09-10')}: 1 review` })
    await user.click(sep)
    expect(sep.classList.contains('sel')).toBe(true)
    expect(aug.classList.contains('sel')).toBe(false)
    expect(document.querySelectorAll('.heat-day.sel')).toHaveLength(1)
  })

  it('makes the Recall by deck list a Tab stop only when it overflows', async () => {
    const many = Array.from({ length: 9 }, (_, k) => ({ deckId: `d${k}`, reviews: 10, recalled: 8, share: 0.8 }))
    mountHistory(historyOf({}, { decks: many }))
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(9))
    expect(screen.getByRole('list', { name: 'Recall by deck' }).tabIndex).toBe(0)
  })

  it('leaves a short Recall by deck list out of the Tab order', async () => {
    mountHistory(historyOf({}, { decks: [{ deckId: 'bio', reviews: 20, recalled: 16, share: 0.8 }] }))
    await screen.findByText('Biology')
    expect(screen.getByRole('list', { name: 'Recall by deck' }).hasAttribute('tabindex')).toBe(false)
  })
})
