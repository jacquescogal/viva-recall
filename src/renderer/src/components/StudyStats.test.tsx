import { StrictMode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Forecast } from '@shared/types'
import { addMonths, monthDays, monthOf } from '@shared/dates'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { deck } from '../testing/fixtures'
import { fmtMonth } from '../studyStats'
import { ForecastCalendar } from './StudyStats'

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
    // November from the 23rd: 2 visible weeks, then 4 blank rows.
    const nov = weekRows(await calendar('2026-11'))
    expect(nov).toHaveLength(6)
    expect(nov.slice(2).every((w) => w.querySelectorAll('button').length === 0)).toBe(true)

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
