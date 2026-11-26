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
import { ForecastCalendar, StudyHistoryPanel } from './StudyStats'

const TODAY = '2026-11-23'

/** What main's study:forecast returns for `month`, given the count due on each local date. */
function forecastFor(due: Record<string, number>, month: string): Forecast {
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
  const after = month <= monthOf(TODAY) ? TODAY : dates[dates.length - 1]
  const later = Object.keys(due)
    .filter((d) => d > after)
    .sort()
  return { today: TODAY, month, days, aheadCounts, nextDue: later[0] ?? null, perCard: { ms: 45_000, estimated: true } }
}

function mount(due: Record<string, number>, onStudyAhead = vi.fn()) {
  const api = stubApi({ 'study:forecast': (_ids, month) => forecastFor(due, month) })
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
    expect(screen.getByTestId('cal-detail').textContent?.trim()).toBe('')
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
    // Nothing selected: the space is kept, but it is blank.
    expect(screen.getByTestId('cal-detail').textContent?.trim()).toBe('')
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
    // Nothing after December.
    const none = screen.getByRole('button', { name: 'Nothing due later' }) as HTMLButtonElement
    expect(none.disabled).toBe(true)
    expect(none.title).toBe(`Nothing is due after ${fmtMonth('2026-12')}`)
    // Both labels are always laid out (one hidden), so the button keeps one width.
    expect(none.textContent).toContain('Next due →')
    expect(screen.queryByRole('button', { name: /^Next due/ })).toBeNull()
  })

  it('is disabled from the current month when only today has cards', async () => {
    mount({ [TODAY]: 2 })
    await calendar('2026-11')
    expect((screen.getByRole('button', { name: 'Nothing due later' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

/** What main's study:history returns: 26 Monday-first weeks from 1 June through today (Monday 23 Nov). */
function historyOf(counts: Record<string, number>, over: Partial<StudyHistory> = {}): StudyHistory {
  const days: StudyHistory['days'] = []
  for (let d = '2026-06-01'; d <= TODAY; d = addDays(d, 1)) days.push({ date: d, count: counts[d] ?? 0 })
  return { today: TODAY, days, streak: { current: 0, longest: 0 }, decks: [], ...over }
}

describe('StudyHistoryPanel', () => {
  const bio = deck({ id: 'bio', name: 'Biology' })
  const chem = deck({ id: 'chem', name: 'Chemistry' })

  function mountHistory(h: StudyHistory | (() => Promise<StudyHistory>)) {
    const api = stubApi({ 'study:history': typeof h === 'function' ? h : () => h })
    render(
      <StrictMode>
        <StudyHistoryPanel deckIds={['bio']} decks={[bio, chem]} version={0} />
      </StrictMode>
    )
    return api
  }
  const heatmap = () => screen.getByRole('group', { name: 'Reviews per day, last 26 weeks' })
  const cells = () => heatmap().children

  it('shows one cell per day with its date and count, shaded by count, in a fixed 26 × 7 grid', async () => {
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
    expect(cells()).toHaveLength(26 * 7)
    expect(within(heatmap()).getAllByRole('img')).toHaveLength(176) // 1 Jun – 23 Nov; the rest of this week is blank
    expect(today.getAttribute('title')).toBe(`${fmtDay(TODAY)}: 5 reviews`)
    expect(today.className).toContain('s4')
    expect(today.className).toContain('today')
    const one = screen.getByRole('img', { name: `${fmtDay('2026-11-20')}: 1 review` })
    expect(one.className).toContain('s1')
    expect(screen.getByRole('img', { name: `${fmtDay('2026-11-19')}: 0 reviews` }).className).toContain('s0')
    // Days after today keep their place but are hidden.
    expect([...cells()].slice(176).every((c) => c.classList.contains('blank'))).toBe(true)

    expect(screen.getByTestId('streak').textContent).toBe('Current streak 5 days · Longest 12 days')
    expect(screen.getByText('Recall by deck · all reviews, 30 days')).toBeTruthy()
    const rows = within(screen.getByRole('list', { name: 'Recall by deck' })).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['Biology80% (20 reviews)', 'Chemistrynot enough data (6 reviews)'])
  })

  it('hovering a day shows its date and count', async () => {
    const user = userEvent.setup()
    mountHistory(historyOf({ '2026-08-03': 3 }))
    const day = await screen.findByRole('img', { name: `${fmtDay('2026-08-03')}: 3 reviews` })
    await user.hover(day)
    expect(day.title).toBe(`${fmtDay('2026-08-03')}: 3 reviews`)
  })

  it('keeps the same footprint while loading, and says so when no deck has reviews', async () => {
    let resolve!: (h: StudyHistory) => void
    mountHistory(() => new Promise<StudyHistory>((r) => (resolve = r)))
    await settle()
    expect(heatmap().getAttribute('aria-busy')).toBe('true')
    expect(cells()).toHaveLength(26 * 7)
    expect(screen.getByTestId('streak').textContent?.trim()).toBe('')
    expect(screen.getByRole('list', { name: 'Recall by deck' })).toBeTruthy()
    resolve(historyOf({}, { streak: { current: 1, longest: 1 } }))
    await waitFor(() => expect(heatmap().getAttribute('aria-busy')).toBeNull())
    expect(cells()).toHaveLength(26 * 7)
    expect(screen.getByTestId('streak').textContent).toBe('Current streak 1 day · Longest 1 day')
    expect(screen.getByRole('listitem').textContent).toBe('No reviews in the last 30 days')
  })
})
