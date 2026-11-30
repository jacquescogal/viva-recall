import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import { appConfig } from '../testing/fixtures'
import { THEME_STORAGE_KEY } from '../theme'
import type { BackupInfo, ConnectionTestResult } from '@shared/types'
import { SetupScreen, testSummary } from './Setup'

const mount = (mode: 'wizard' | 'settings') =>
  render(
    <StrictMode>
      <SetupScreen mode={mode} config={appConfig({ setupComplete: mode === 'settings' })} onDone={vi.fn()} />
    </StrictMode>
  )

describe('SetupScreen appearance', () => {
  it('shows the theme control in an Appearance section in settings mode and applies a pick without saving', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const api = stubApi({ 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeTruthy()
    expect((screen.getByRole('radio', { name: 'Dark' }) as HTMLInputElement).checked).toBe(true)

    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(api.callsTo('appearance:setTheme')).toEqual([['light']])
    expect(api.callsTo('config:save')).toEqual([])
  })

  it('shows no theme control at any step of the first-run wizard', async () => {
    stubApi()
    const user = userEvent.setup()
    mount('wizard')
    const noTheme = () => {
      expect(screen.queryByRole('radiogroup', { name: 'Theme' })).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Appearance' })).toBeNull()
    }
    noTheme()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    noTheme()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    noTheme()
  })
})

describe('SetupScreen marker choice', () => {
  it('is one radio group that the arrow keys move through', async () => {
    stubApi({ 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const group = screen.getByRole('radiogroup', { name: 'Marker' })
    const jev = screen.getByRole('radio', { name: 'Jev (TypeSafe API) · recommended' }) as HTMLInputElement
    const laya = screen.getByRole('radio', { name: 'Laya (local) · experimental' }) as HTMLInputElement
    expect(group.contains(jev) && group.contains(laya)).toBe(true)
    expect(jev.name).toBe(laya.name)
    expect(jev.checked).toBe(true)
    await user.click(jev)
    await user.keyboard('{ArrowRight}')
    expect(laya.checked).toBe(true)
    expect(screen.getByLabelText('Laya server URL')).toBeTruthy()
  })
})

const results = (fail: ConnectionTestResult['target'][] = []): ConnectionTestResult[] =>
  (['marker', 'generator', 'appeal'] as const).map((target) => ({ target, ok: !fail.includes(target), message: fail.includes(target) ? 'bad key' : 'ok' }))

/** A promise the test resolves itself, to look at a button while its action is still running. */
function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const saveEcho = { 'config:save': (c: unknown) => c }
/** Every status line's text (each Settings section has one, saying "Saved" or why not). */
const statuses = () => screen.getAllByRole('status').map((s) => s.textContent)
/** Waits for a status line to say `text` (saves run one at a time, after the event that asked for them). */
const showsStatus = (text: string) => waitFor(() => expect(statuses()).toContain(text))
/** The section heading's status line. */
const sectionStatus = (heading: string) => screen.getByRole('heading', { name: heading }).closest('.panel')!.querySelector('[role="status"]') as HTMLElement
const backup: BackupInfo = { name: 'study-20261127-090000-daily.db', kind: 'daily', created_at: '2026-11-27T09:00:00.000Z', bytes: 8192 }

/** The wizard between two outside buttons, so leaving the wizard with Tab would land on one of them. */
const mountWizardBetween = () =>
  render(
    <StrictMode>
      <button>before</button>
      <div data-testid="wizard">
        <SetupScreen mode="wizard" config={appConfig({ setupComplete: false })} onDone={vi.fn()} />
      </div>
      <button>after</button>
    </StrictMode>
  )

describe('SetupScreen wizard keyboard', () => {
  it('moves focus to the new step heading after Next or Back with Enter, and Shift+Tab stays in the wizard', async () => {
    stubApi()
    const user = userEvent.setup()
    mountWizardBetween()
    const wizard = screen.getByTestId('wizard')
    screen.getByRole('button', { name: 'Next' }).focus()
    await user.keyboard('{Enter}')
    const heading = screen.getByRole('heading', { name: 'LLM agents' })
    expect(document.activeElement).toBe(heading)
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(wizard.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next' }))

    screen.getByRole('button', { name: 'Back' }).focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Marker' }))
  })

  it('wraps Tab from the last control to the first, and Shift+Tab back', async () => {
    stubApi()
    const user = userEvent.setup()
    mountWizardBetween()
    const next = screen.getByRole('button', { name: 'Next' })
    next.focus()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Jev (TypeSafe API) · recommended' }))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(next)
  })

  it('marks the current step', async () => {
    stubApi()
    const user = userEvent.setup()
    mount('wizard')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    const current = [...document.querySelectorAll('.steps [aria-current="step"]')].map((e) => e.textContent)
    expect(current).toEqual(['2. Agents'])
  })
})

describe('SetupScreen settings keyboard', () => {
  it('Tabs through every control once, in visual order, from the theme bar to the last backup', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    stubApi({ 'appearance:setTheme': () => undefined, 'backup:list': () => ({ backups: [backup], lastFailure: null }) })
    const user = userEvent.setup()
    mount('settings')
    await screen.findByRole('button', { name: 'Restore…' })
    // A label's text starts with the field's name (some add a "saved: …" note after it).
    const label = (text: string) => screen.getByLabelText(new RegExp(`^${text}`), { selector: 'input, select' })
    const expected = [
      screen.getByRole('radio', { name: 'Dark' }),
      label('New cards per day'),
      label('Reviews per day'),
      label('Desired retention'),
      label('Maximum interval'),
      screen.getByRole('checkbox', { name: 'Fuzz due dates' }),
      label('Leech threshold'),
      screen.getByRole('checkbox', { name: 'Suspend leeches automatically' }),
      screen.getByRole('radio', { name: 'Jev (TypeSafe API) · recommended' }),
      label('TypeSafe API key'),
      label('Pinned model version'),
      screen.getByRole('checkbox', { name: 'Use the same settings for all agents' }),
      label('Preset'),
      label('API type'),
      label('Base URL'),
      label('Model'),
      label('API key'),
      label('Concurrent generations'),
      label('Default multiple-choice options'),
      screen.getByRole('button', { name: 'Test connections' }),
      label('Keep daily backups for'),
      screen.getByRole('button', { name: 'Back up now' }),
      screen.getByRole('button', { name: 'Restore from file…' }),
      screen.getByRole('button', { name: 'Open backups folder' }),
      screen.getByRole('button', { name: 'Restore…' })
    ]
    // Settings saves as it goes: there is no Save settings button.
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull()
    expected[0].focus()
    const reached = [document.activeElement]
    while (document.activeElement !== expected.at(-1) && reached.length < 30) {
      await user.tab()
      reached.push(document.activeElement)
    }
    expect(reached).toEqual(expected)
  })

  it('announces the connection test outcome and keeps focus on Test connections', async () => {
    const pending = deferred<ConnectionTestResult[]>()
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined, 'config:test': () => pending.promise })
    const user = userEvent.setup()
    mount('settings')
    const button = screen.getByRole('button', { name: 'Test connections' })
    const panel = button.closest('.panel') as HTMLElement
    button.focus()
    await user.keyboard('{Enter}')
    const busy = screen.getByRole('button', { name: 'Testing…' })
    expect(busy).toBe(button)
    expect(busy.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(button)
    expect(within(panel).getByRole('status').textContent).toBe('Testing connections…')
    // A second press while testing is ignored.
    await user.keyboard('{Enter}')
    expect(api.callsTo('config:test')).toHaveLength(1)
    await act(async () => pending.resolve(results(['appeal'])))
    expect(within(panel).getByRole('status').textContent).toBe('1 of 3 connections failed: appeal.')
    expect(document.activeElement).toBe(button)
    expect(button.hasAttribute('aria-disabled')).toBe(false)
  })

  it('announces a failed connection test', async () => {
    stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const button = screen.getByRole('button', { name: 'Test connections' })
    button.focus()
    await user.keyboard('{Enter}')
    const panel = button.closest('.panel') as HTMLElement
    expect(within(panel).getByRole('status').textContent).toBe('Connection test failed: No window.api stub for config:test')
    expect(document.activeElement).toBe(button)
  })

  it('saves a pick at once and says "Saved" in its section, keeping focus on the control', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const options = screen.getByLabelText(/^Default multiple-choice options/, { selector: 'select' })
    options.focus()
    await user.selectOptions(options, '3')
    await waitFor(() => expect(sectionStatus('LLM agents').textContent).toBe('Saved'))
    expect(api.callsTo('config:save')).toHaveLength(1)
    expect(api.callsTo('config:save')[0][0].mcqDefaultOptions).toBe(3)
    expect(document.activeElement).toBe(options)
  })

  it('saves a typed field when it is left, not on each keystroke, and leaving it unchanged saves nothing', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const model = screen.getByLabelText(/^Pinned model version/, { selector: 'input' })
    await user.click(model)
    await user.tab()
    expect(api.callsTo('config:save')).toEqual([])
    await user.click(model)
    await user.type(model, '-b')
    expect(api.callsTo('config:save')).toEqual([])
    await user.tab()
    await waitFor(() => expect(sectionStatus('Marker').textContent).toBe('Saved'))
    expect(api.callsTo('config:save')).toHaveLength(1)
    expect(api.callsTo('config:save')[0][0].marker.jevModel).toBe('jev-1.14.0-b')
    // No model call: nothing but the save.
    expect(api.callsTo('config:test')).toEqual([])
  })
})

describe('SetupScreen daily limits', () => {
  it('saves New cards per day on Enter and announces the save', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    expect(screen.getByRole('heading', { name: 'Daily limits' })).toBeTruthy()
    const field = screen.getByRole('spinbutton', { name: 'New cards per day' }) as HTMLInputElement
    expect(field.value).toBe('30')
    expect((screen.getByRole('spinbutton', { name: 'Reviews per day' }) as HTMLInputElement).value).toBe('300')
    expect(screen.getByText(/Studying a subdeck on its own uses only the subdeck's limits, not its parent's\./)).toBeTruthy()
    await user.clear(field)
    await user.type(field, '20')
    expect(api.callsTo('config:save')).toEqual([])
    await user.keyboard('{Enter}')
    await waitFor(() => expect(sectionStatus('Daily limits').textContent).toBe('Saved'))
    const saved = api.callsTo('config:save')
    expect(saved).toHaveLength(1)
    expect(saved[0][0].limits).toEqual({ newPerDay: 20, reviewsPerDay: 300 })
    expect(document.activeElement).toBe(field)
  })

  it('refuses to save a limit outside 0–9999 or left empty', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const field = screen.getByRole('spinbutton', { name: 'Reviews per day' })
    await user.clear(field)
    await user.type(field, '10000')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    await user.keyboard('{Enter}')
    await showsStatus('Not saved: Daily limits: Enter a whole number from 0 to 9999.')
    expect(api.callsTo('config:save')).toEqual([])
    await user.clear(field)
    await user.tab()
    await showsStatus('Not saved: Daily limits: Enter a whole number from 0 to 9999.')
    expect(api.callsTo('config:save')).toEqual([])
  })

  it('is not part of the first-run wizard', () => {
    stubApi()
    mount('wizard')
    expect(screen.queryByRole('heading', { name: 'Daily limits' })).toBeNull()
  })
})

describe('SetupScreen leeches', () => {
  it('shows the defaults after Scheduling and explains that a new threshold never suspends cards in bulk', () => {
    stubApi({ 'appearance:setTheme': () => undefined })
    mount('settings')
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings.indexOf('Leeches')).toBe(headings.indexOf('Scheduling') + 1)
    expect((screen.getByRole('spinbutton', { name: 'Leech threshold' }) as HTMLInputElement).value).toBe('8')
    expect((screen.getByRole('checkbox', { name: 'Suspend leeches automatically' }) as HTMLInputElement).checked).toBe(false)
    expect(screen.getByText(/A new threshold applies from now on/).textContent).toContain('never suspends cards in bulk')
  })

  it('saves threshold 5 when the field is left, and automatic suspension when toggled with Space', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const field = screen.getByRole('spinbutton', { name: 'Leech threshold' })
    await user.clear(field)
    await user.type(field, '5')
    await user.tab()
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(1))
    expect(api.callsTo('config:save')[0][0].leech).toEqual({ threshold: 5, autoSuspend: false })
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Suspend leeches automatically' }))
    await user.keyboard(' ')
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(2))
    expect(api.callsTo('config:save')[1][0].leech).toEqual({ threshold: 5, autoSuspend: true })
    await waitFor(() => expect(sectionStatus('Leeches').textContent).toBe('Saved'))
  })

  it('refuses to save a threshold outside 2–99', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const field = screen.getByRole('spinbutton', { name: 'Leech threshold' })
    await user.clear(field)
    await user.type(field, '1')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Enter a whole number from 2 to 99.')).toBeTruthy()
    await user.keyboard('{Enter}')
    await showsStatus('Not saved: Leech threshold: Enter a whole number from 2 to 99.')
    expect(api.callsTo('config:save')).toEqual([])
  })

  it("the threshold field is described by its hint, and by its error too while the value can't be saved", async () => {
    stubApi({ 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    const field = screen.getByRole('spinbutton', { name: 'Leech threshold' })
    const hint = screen.getByText('Times a card is forgotten after being learned.')
    expect(hint.id).toBeTruthy()
    expect(field.getAttribute('aria-describedby')).toBe(hint.id)
    expect(field.getAttribute('aria-invalid')).toBeNull()
    await user.clear(field)
    await user.type(field, '100')
    const error = screen.getByText('Enter a whole number from 2 to 99.')
    expect(error.id).toBeTruthy()
    expect(field.getAttribute('aria-describedby')!.split(' ').sort()).toEqual([error.id, hint.id].sort())
    await user.clear(field)
    await user.type(field, '12')
    expect(field.getAttribute('aria-describedby')).toBe(hint.id)
  })

  it('is not part of the first-run wizard', () => {
    stubApi()
    mount('wizard')
    expect(screen.queryByRole('heading', { name: 'Leeches' })).toBeNull()
  })
})

describe('SetupScreen scheduling', () => {
  const retention = () => screen.getByRole('spinbutton', { name: 'Desired retention (%)' }) as HTMLInputElement
  const interval = () => screen.getByRole('spinbutton', { name: 'Maximum interval (days)' }) as HTMLInputElement
  const fuzz = () => screen.getByRole('checkbox', { name: 'Fuzz due dates' }) as HTMLInputElement

  it('shows the defaults after Daily limits, explains the trade-off, and says changes are future-only', () => {
    stubApi({ 'appearance:setTheme': () => undefined })
    mount('settings')
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings.indexOf('Scheduling')).toBe(headings.indexOf('Daily limits') + 1)
    expect(retention().value).toBe('90')
    expect(interval().value).toBe('36500')
    expect(fuzz().checked).toBe(true)
    expect(screen.getByText(/Higher means you remember more but review more often/)).toBeTruthy()
    expect(screen.getByText(/3 days or more/)).toBeTruthy()
    expect(screen.getByText(/Changes apply from each card's next review/)).toBeTruthy()
  })

  it('saves 85% as 0.85, the maximum interval and fuzz off as each is changed', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    await user.clear(retention())
    await user.type(retention(), '85')
    expect(api.callsTo('config:save')).toEqual([])
    await user.clear(interval())
    await user.type(interval(), '365')
    await user.click(fuzz())
    await waitFor(() => expect(api.callsTo('config:save').at(-1)?.[0].fsrs).toEqual({ desiredRetention: 0.85, maximumInterval: 365, enableFuzz: false }))
    // Each change was saved as it was made: the first save already held the new retention.
    expect(api.callsTo('config:save')[0]![0].fsrs?.desiredRetention).toBe(0.85)
    expect(api.callsTo('config:save').length).toBeGreaterThan(1)
    await waitFor(() => expect(sectionStatus('Scheduling').textContent).toBe('Saved'))
  })

  it('shows the saved scheduling settings', () => {
    stubApi({ 'appearance:setTheme': () => undefined })
    render(
      <SetupScreen
        mode="settings"
        config={appConfig({ fsrs: { desiredRetention: 0.8, maximumInterval: 120, enableFuzz: false } })}
        onDone={vi.fn()}
      />
    )
    expect(retention().value).toBe('80')
    expect(interval().value).toBe('120')
    expect(fuzz().checked).toBe(false)
  })

  it.each(['98', '69', '', '85.5'])('refuses a desired retention of "%s" with an inline error, saving nothing', async (bad) => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    await user.clear(retention())
    if (bad) await user.type(retention(), bad)
    expect(retention().getAttribute('aria-invalid')).toBe('true')
    // The error comes first in the field's description, then the workload estimate.
    const error = document.getElementById(retention().getAttribute('aria-describedby')!.split(' ')[0])
    expect(error?.textContent).toBe('Enter a whole number from 70 to 97.')
    await user.tab()
    await showsStatus('Not saved: Desired retention: Enter a whole number from 70 to 97.')
    expect(api.callsTo('config:save')).toEqual([])
  })

  it('refuses a maximum interval of 0 with an inline error, saving nothing', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount('settings')
    await user.clear(interval())
    await user.type(interval(), '0')
    expect(screen.getByText('Enter a whole number of days from 1 to 36500.')).toBeTruthy()
    await user.keyboard('{Enter}')
    await showsStatus('Not saved: Maximum interval: Enter a whole number of days from 1 to 36500.')
    expect(api.callsTo('config:save')).toEqual([])
    // Fixed, it saves.
    await user.clear(interval())
    await user.type(interval(), '30')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(1))
    expect(api.callsTo('config:save')[0][0].fsrs).toEqual({ desiredRetention: 0.9, maximumInterval: 30, enableFuzz: true })
  })

  /** The field's description: the text of every element its aria-describedby names. */
  const description = (el: HTMLElement) =>
    (el.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ')
  const workload = (points: [number, number][], reviewCards = 10, newPerDay = 0) => ({
    reviewCards,
    newPerDay,
    points: points.map(([retention, reviewsPerDay]) => ({ retention, reviewsPerDay }))
  })

  it('shows a rough workload estimate under Desired retention for every active deck, as the field\'s description', async () => {
    const api = stubApi({
      'appearance:setTheme': () => undefined,
      'study:workload': () => workload([[0.9, 42.4], [0.85, 30.2], [0.95, 69.6]])
    })
    mount('settings')
    const line = await screen.findByText('About 42 reviews/day at 90% · 30 at 85% · 70 at 95% (rough estimate)')
    expect(line.closest('.scheduling-retention')).toBe(retention().closest('.scheduling-retention'))
    expect(description(retention())).toBe(line.textContent)
    expect(api.callsTo('study:workload').at(-1)).toEqual([[], [0.9, 0.85, 0.95]])
  })

  it('says there is not enough review history yet when no card is in the Review state', async () => {
    stubApi({ 'appearance:setTheme': () => undefined, 'study:workload': () => workload([[0.9, 0], [0.85, 0], [0.95, 0]], 0) })
    mount('settings')
    expect(await screen.findByText("0 reviews/day so far: there isn't enough review history yet for an estimate.")).toBeTruthy()
  })

  it('follows a valid typed retention, keeps the last valid one while the field is invalid, and refreshes after a save', async () => {
    const api = stubApi({
      ...saveEcho,
      'appearance:setTheme': () => undefined,
      'study:workload': (_ids, rs) => workload(rs.map((r) => [r, r * 100]))
    })
    const user = userEvent.setup()
    mount('settings')
    await user.clear(retention())
    await user.type(retention(), '80')
    expect(await screen.findByText('About 80 reviews/day at 80% · 75 at 75% · 85 at 85% (rough estimate)')).toBeTruthy()
    expect(api.callsTo('study:workload').at(-1)).toEqual([[], [0.8, 0.75, 0.85]])
    await user.clear(retention())
    await user.type(retention(), '97')
    expect(await screen.findByText('About 97 reviews/day at 97% · 92 at 92% (rough estimate)')).toBeTruthy()
    const before = api.callsTo('study:workload').length
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(1))
    await waitFor(() => expect(api.callsTo('study:workload').length).toBeGreaterThan(before))
    expect(api.callsTo('study:workload').at(-1)).toEqual([[], [0.97, 0.92]])
  })

  it('is not part of the first-run wizard', async () => {
    stubApi()
    const user = userEvent.setup()
    mount('wizard')
    for (let step = 0; step < 3; step++) {
      expect(screen.queryByRole('heading', { name: 'Scheduling' })).toBeNull()
      expect(screen.queryByRole('checkbox', { name: 'Fuzz due dates' })).toBeNull()
      if (step < 2) await user.click(screen.getByRole('button', { name: 'Next' }))
    }
  })
})

describe('SetupScreen saves each change as it is made', () => {
  it('saves limits, keep-days and scheduling each as its field is left, every save holding the earlier ones', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined, 'backup:list': () => ({ backups: [], lastFailure: null }) })
    const user = userEvent.setup()
    mount('settings')
    const set = async (el: HTMLElement, v: string) => {
      await user.clear(el)
      await user.type(el, v)
    }
    await set(screen.getByRole('spinbutton', { name: 'New cards per day' }), '15')
    await set(screen.getByLabelText(/^Keep daily backups for/), '21')
    await set(screen.getByRole('spinbutton', { name: 'Desired retention (%)' }), '85')
    await user.tab()
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(3))
    const saved = api.callsTo('config:save')
    expect(saved[0][0].limits).toEqual({ newPerDay: 15, reviewsPerDay: 300 })
    expect(saved.at(-1)![0]).toMatchObject({
      limits: { newPerDay: 15, reviewsPerDay: 300 },
      backups: { keepDays: 21 },
      fsrs: { desiredRetention: 0.85, maximumInterval: 36500, enableFuzz: true }
    })
  })

  it.each([
    ['Reviews per day', '10000', 'Daily limits: Enter a whole number from 0 to 9999.'],
    ['Maximum interval (days)', '0', 'Maximum interval: Enter a whole number of days from 1 to 36500.'],
    ['Leech threshold', '1', 'Leech threshold: Enter a whole number from 2 to 99.']
  ])('Test connections with %s at %s saves and tests nothing', async (name, bad, problem) => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined, 'config:test': () => results() })
    const user = userEvent.setup()
    mount('settings')
    const field = screen.getByRole('spinbutton', { name })
    await user.clear(field)
    await user.type(field, bad)
    const button = screen.getByRole('button', { name: 'Test connections' })
    button.focus()
    await user.keyboard('{Enter}')
    expect(api.callsTo('config:save')).toEqual([])
    expect(api.callsTo('config:test')).toEqual([])
    const panel = button.closest('.panel') as HTMLElement
    expect(within(panel).getByRole('status').textContent).toBe(`Connections not tested: ${problem}`)
    expect(document.activeElement).toBe(button)
    // Only the status says so: no second error notice repeats it.
    expect(within(panel).queryByRole('alert')).toBeNull()
  })

  it('a repeated refused Test connections empties the status first, so it is announced again', async () => {
    stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined, 'config:test': () => results() })
    const user = userEvent.setup()
    mount('settings')
    const field = screen.getByRole('spinbutton', { name: 'Reviews per day' })
    await user.clear(field)
    await user.type(field, '10000')
    const button = screen.getByRole('button', { name: 'Test connections' })
    const status = within(button.closest('.panel') as HTMLElement).getByRole('status')
    button.focus()
    await user.keyboard('{Enter}')
    const refused = 'Connections not tested: Daily limits: Enter a whole number from 0 to 9999.'
    expect(status.textContent).toBe(refused)
    // The same text set again would change nothing in the DOM; emptied first, the region's text is removed and re-added.
    const changes: string[] = []
    const watch = new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.removedNodes) changes.push(`-${n.textContent}`)
        for (const n of r.addedNodes) changes.push(`+${n.textContent}`)
        if (r.type === 'characterData') changes.push(`~${r.target.textContent}`)
      }
    })
    watch.observe(status, { childList: true, characterData: true, subtree: true })
    await user.keyboard('{Enter}')
    await act(async () => undefined)
    watch.takeRecords()
    watch.disconnect()
    expect(changes.length).toBeGreaterThan(0)
    expect(status.textContent).toBe(refused)
  })

  it('a repeated refused save is announced again, shown once and saves nothing', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined, 'backup:list': () => ({ backups: [], lastFailure: null }) })
    const user = userEvent.setup()
    const { container } = mount('settings')
    const field = screen.getByRole('spinbutton', { name: 'Reviews per day' })
    await user.clear(field)
    await user.type(field, '10000')
    const status = sectionStatus('Daily limits')
    await user.keyboard('{Enter}')
    const refused = 'Not saved: Daily limits: Enter a whole number from 0 to 9999.'
    await waitFor(() => expect(status.textContent).toBe(refused))
    const changes: string[] = []
    const watch = new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.removedNodes) changes.push(`-${n.textContent}`)
        for (const n of r.addedNodes) changes.push(`+${n.textContent}`)
      }
    })
    watch.observe(status, { childList: true, subtree: true })
    await user.keyboard('{Enter}')
    await waitFor(() => expect(changes.length).toBeGreaterThan(0))
    watch.disconnect()
    // A new node each time, so a screen reader announces it again.
    expect(status.textContent).toBe(refused)
    expect(api.callsTo('config:save')).toEqual([])
    expect(document.activeElement).toBe(field)
    // The status is the refusal's one notice (the field shows the error): no error notice repeats it.
    expect(container.querySelectorAll('.notice.bad')).toHaveLength(0)
    expect(screen.getAllByText(refused)).toHaveLength(1)
  })

  it('a failed save says so in its section\'s status line', async () => {
    stubApi({
      'config:save': () => {
        throw new Error('disk full')
      },
      'appearance:setTheme': () => undefined,
      'backup:list': () => ({ backups: [], lastFailure: null })
    })
    const user = userEvent.setup()
    const { container } = mount('settings')
    await user.click(screen.getByRole('checkbox', { name: 'Fuzz due dates' }))
    await waitFor(() => expect(sectionStatus('Scheduling').textContent).toBe('Not saved: disk full'))
    expect(container.querySelectorAll('.notice.bad')).toHaveLength(0)
  })
})

describe('testSummary', () => {
  it('says all passed or which failed', () => {
    expect(testSummary(results())).toBe('All connections passed.')
    expect(testSummary(results(['marker', 'appeal']))).toBe('2 of 3 connections failed: marker, appeal.')
  })
})

describe('SetupScreen backups', () => {
  it('shows a Backups section in Settings and saves keep-days when the field is left', async () => {
    const api = stubApi({ ...saveEcho, 'appearance:setTheme': () => undefined, 'backup:list': () => ({ backups: [backup], lastFailure: null }) })
    const user = userEvent.setup()
    mount('settings')
    expect(screen.getByRole('heading', { name: 'Backups' })).toBeTruthy()
    const days = screen.getByLabelText(/^Keep daily backups for/) as HTMLInputElement
    expect(days.value).toBe('7')
    await user.clear(days)
    await user.type(days, '14')
    expect(api.callsTo('config:save')).toEqual([])
    await user.tab()
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(1))
    expect(api.callsTo('config:save')[0][0].backups).toEqual({ keepDays: 14 })
    await waitFor(() => expect(sectionStatus('Backups').textContent).toBe('Saved'))
  })

  it('shows no Backups section at any step of the first-run wizard', async () => {
    const api = stubApi()
    const user = userEvent.setup()
    mount('wizard')
    for (let step = 0; step < 3; step++) {
      expect(screen.queryByRole('heading', { name: 'Backups' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull()
      if (step < 2) await user.click(screen.getByRole('button', { name: 'Next' }))
    }
    expect(api.callsTo('backup:list')).toEqual([])
  })
})
