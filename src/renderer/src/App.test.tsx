import { StrictMode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { App, focusScreen } from './App'
import { ipcError, stubApi, type ApiStubs } from './testing/api'
import { EVENTS } from '@shared/ipc'
import type { Card } from '@shared/types'
import { appConfig, deck, mcqCard } from './testing/fixtures'
import { settle } from './testing/settle'
import { THEME_STORAGE_KEY } from './theme'

const stubs = (over: ApiStubs = {}): ApiStubs => ({
  'config:get': () => appConfig(),
  'marker:status': () => ({}),
  'cards:list': () => [],
  'decks:list': () => [deck()],
  'decks:stats': () => ({}),
  'appearance:setTheme': () => undefined,
  ...over
})

const mount = () =>
  render(
    <StrictMode>
      <App />
    </StrictMode>
  )

/** The main app sidebar (the Library's deck panel is a navigation landmark too). */
const sidebar = async () => (await screen.findAllByRole('navigation')).find((n) => n.classList.contains('nav'))!

describe('App', () => {
  it('sends the saved theme to main exactly once when it loads under StrictMode', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const api = stubApi(stubs())
    mount()
    await waitFor(() => expect(api.callsTo('appearance:setTheme')).toEqual([['dark']]))
    await sidebar()
    // Let any second StrictMode effect pass run before checking nothing more was sent.
    await settle()
    expect(api.callsTo('appearance:setTheme')).toEqual([['dark']])
  })

  it('sends the saved theme once during the first-run wizard too, which shows no theme control', async () => {
    const api = stubApi(stubs({ 'config:get': () => appConfig({ setupComplete: false }) }))
    mount()
    expect(await screen.findByRole('heading', { name: 'Set up Viva Recall' })).toBeTruthy()
    await settle()
    expect(api.callsTo('appearance:setTheme')).toEqual([['system']])
    expect(screen.queryByRole('radiogroup', { name: 'Theme' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Appearance' })).toBeNull()
  })

  it.each([
    ['Jev', appConfig()],
    ['Laya', appConfig({ marker: { ...appConfig().marker, kind: 'laya' } })]
  ])('shows neither the theme control nor a Marker line in the sidebar (%s)', async (_name, config) => {
    stubApi(stubs({ 'config:get': () => config }))
    mount()
    const nav = await sidebar()
    await settle()
    expect(within(nav).queryByRole('radiogroup', { name: 'Theme' })).toBeNull()
    expect(within(nav).queryByText(/Marker:/)).toBeNull()
    expect(within(nav).queryByText(/jev-1\.14\.0|\(local\)/)).toBeNull()
  })

  it('shows a Marker unreachable line in the sidebar only when the marker status reports an error', async () => {
    stubApi(stubs({ 'marker:status': () => ({ error: 'connect ECONNREFUSED' }) }))
    mount()
    const nav = await sidebar()
    expect(await within(nav).findByText('Marker unreachable')).toBeTruthy()
    expect(within(nav).queryByText(/Marker:/)).toBeNull()
  })

  it('shows no marker line in the sidebar while the marker is reachable', async () => {
    const api = stubApi(stubs())
    mount()
    const nav = await sidebar()
    await waitFor(() => expect(api.callsTo('marker:status').length).toBeGreaterThan(0))
    await settle()
    expect(within(nav).queryByText(/Marker/)).toBeNull()
  })

  it('has the theme control on the Settings page, and opening it sends nothing more to main', async () => {
    const api = stubApi(stubs())
    const user = userEvent.setup()
    mount()
    await user.click(within(await sidebar()).getByRole('button', { name: 'Settings' }))
    expect(await screen.findByRole('heading', { name: 'Appearance' })).toBeTruthy()
    const group = screen.getByRole('radiogroup', { name: 'Theme' })
    await settle()
    expect(api.callsTo('appearance:setTheme')).toEqual([['system']])

    await user.click(within(group).getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(api.callsTo('appearance:setTheme')).toEqual([['system'], ['dark']])
  })

  it('leaves fixing cards out of the attention counts and updates their row live when the fix finishes', async () => {
    const free = (over: Partial<Card>): Card => mcqCard({ kind: 'free', mcq: null, status: 'needs_attention', status_reason: 'Hard to mark', ...over })
    let list: Card[] = [
      free({ id: 'a', question: 'Still flagged?' }),
      free({ id: 'b', question: 'Being fixed?', fixing: 'fixing', fixing_since: '2026-01-01T00:00:00.000Z' }),
      free({ id: 'c', question: 'Imported?', status: 'queued', status_reason: null })
    ]
    const api = stubApi(stubs({ 'cards:list': () => list }))
    mount()
    const nav = await sidebar()
    const row = async (q: string) => (await screen.findByText(q)).closest('tr')!
    await waitFor(async () => expect(within(await row('Being fixed?')).getByText('Fixing…')).toBeTruthy())
    expect(within(await row('Being fixed?')).queryByText('Needs attention')).toBeNull()
    expect(within(await row('Being fixed?')).queryByText('Hard to mark')).toBeNull()
    expect(within(await row('Imported?')).getByText('Queued')).toBeTruthy()
    expect(within(nav).getByRole('button', { name: /Library/ }).textContent).toBe('Library1 !')
    expect(screen.getByText(/1 card needs attention/)).toBeTruthy()

    list = list.map((c) => (c.id === 'b' ? { ...c, status: 'ready', status_reason: null, fixing: null, fixing_since: null } : c))
    act(() => api.emit(EVENTS.cardsChanged, 'b'))
    // Ready is the normal state: the row's status badge goes, and nothing says it needs attention.
    await waitFor(async () => expect(within(await row('Being fixed?')).queryByText('Fixing…')).toBeNull())
    expect((await row('Being fixed?')).querySelector('.badge')).toBeNull()
  })

  it("Study options' Use default choices show the new defaults once Settings has saved them", async () => {
    let config = appConfig()
    const api = stubApi(
      stubs({
        'config:get': () => config,
        'config:save': (c) => (config = c as typeof config),
        'decks:list': () => [deck({ id: 'bio', name: 'Biology' })],
        'decks:stats': () => ({ bio: { cards: 0, due: 0 } }),
        'decks:inheritedRetention': () => ({ value: config.fsrs?.desiredRetention ?? 0.9, from: null })
      })
    )
    const user = userEvent.setup()
    mount()
    await user.click(within(await sidebar()).getByRole('button', { name: 'Settings' }))
    const set = async (name: string, v: string) => {
      const field = await screen.findByRole('spinbutton', { name })
      await user.clear(field)
      await user.type(field, v)
    }
    await set('New cards per day', '20')
    await set('Desired retention (%)', '85')
    await user.keyboard('{Enter}')
    // Each field saved when it was done with: the second save holds both.
    await waitFor(() => expect(api.callsTo('config:save')).toHaveLength(2))
    await waitFor(() => expect(api.callsTo('config:get').length).toBeGreaterThan(1))

    await user.click(within(await sidebar()).getByRole('button', { name: /^Library/ }))
    const tree = await screen.findByRole('tree')
    await user.click(within(tree).getByRole('button', { name: 'Biology' }))
    await user.click(await screen.findByRole('button', { name: 'Study options' }))
    const group = (name: string) => screen.findByRole('radiogroup', { name })
    expect(within(await group('New cards per day')).getByRole('radio', { name: 'Use default (20)' })).toBeTruthy()
    expect(within(await group('Reviews per day')).getByRole('radio', { name: 'Use default (300)' })).toBeTruthy()
    expect(within(await group('Desired retention')).getByRole('radio', { name: 'Use default (85%)' })).toBeTruthy()
  })

  describe('keyboard', () => {
    /** Everything the sidebar screens ask for on open, so each renders its real heading and default focus. */
    const screens = (over: ApiStubs = {}): ApiStubs =>
      stubs({
        'cards:since': () => [],
        'study:stats': () => undefined,
        'study:forecast': () => undefined,
        'study:history': () => undefined,
        'study:dueNext': () => null,
        ...over
      })
    const navButton = async (name: string) => within(await sidebar()).getByRole('button', { name })

    it('opens Study with Ctrl+3 from the Library, with Start session focused', async () => {
      stubApi(screens())
      const user = userEvent.setup()
      mount()
      await sidebar()
      await settle()
      await user.keyboard('{Control>}3{/Control}')
      expect(await screen.findByRole('heading', { name: 'Study' })).toBeTruthy()
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Start session/ }))
      expect((await navButton('Study')).getAttribute('aria-current')).toBe('page')
    })

    it('opens Exam from the sidebar with Enter and with Ctrl+4, with Start exam focused', async () => {
      stubApi(screens({ 'exam:list': () => [] }))
      const user = userEvent.setup()
      mount()
      const exam = await navButton('Exam')
      exam.focus()
      await user.keyboard('{Enter}')
      expect(await screen.findByRole('heading', { name: 'Exam', level: 1 })).toBeTruthy()
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Start exam/ })))
      expect(exam.getAttribute('aria-current')).toBe('page')
      // From another section, the shortcut lands on Start exam too.
      await user.keyboard('{Control>}1{/Control}')
      await waitFor(async () => expect((await navButton('Library')).getAttribute('aria-current')).toBe('page'))
      await settle()
      await user.keyboard('{Control>}4{/Control}')
      expect(await screen.findByRole('heading', { name: 'Exam', level: 1 })).toBeTruthy()
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Start exam/ })))
    })

    it('numbers sections in sidebar order: Ctrl+5 is Settings without Calibration, Ctrl+9 is nothing', async () => {
      stubApi(screens())
      const user = userEvent.setup()
      mount()
      await sidebar()
      await settle()
      await user.keyboard('{Control>}9{/Control}')
      await settle()
      expect((await navButton('Library')).getAttribute('aria-current')).toBe('page')
      await user.keyboard('{Control>}5{/Control}')
      expect(await screen.findByRole('heading', { name: 'Settings' })).toBeTruthy()
      // Held keys never navigate.
      fireEvent.keyDown(document.activeElement ?? document.body, { key: '1', code: 'Digit1', ctrlKey: true, repeat: true })
      await settle()
      expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy()
    })

    it('types ? and ignores section shortcuts in the Write cards Question field', async () => {
      stubApi(screens())
      const user = userEvent.setup()
      mount()
      await user.click(await navButton('Write cards'))
      const question = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
      expect(document.activeElement).toBe(question)
      await user.keyboard('Why?')
      await user.keyboard('{Control>}3{/Control}')
      await settle()
      expect(question.value).toBe('Why?')
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByRole('heading', { name: 'Write cards' })).toBeTruthy()
      expect((await navButton('Write cards')).getAttribute('aria-current')).toBe('page')
    })

    it('opens the shortcuts help on ?, keeps Tab inside, and Esc returns focus to where it was', async () => {
      stubApi(screens())
      const user = userEvent.setup()
      mount()
      const settings = await navButton('Settings')
      settings.focus()
      await user.keyboard('?')
      const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })
      expect(dialog.contains(document.activeElement)).toBe(true)
      expect(within(dialog).getByText('Go to Study')).toBeTruthy()
      for (let k = 0; k < 4; k++) {
        await user.tab()
        expect(dialog.contains(document.activeElement)).toBe(true)
      }
      // No section change behind the dialog.
      await user.keyboard('{Control>}3{/Control}')
      expect((await navButton('Library')).getAttribute('aria-current')).toBe('page')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement).toBe(settings)
    })

    it('moves focus to the new screen heading after Enter on a sidebar button, and marks it current', async () => {
      stubApi(screens())
      const user = userEvent.setup()
      mount()
      const settings = await navButton('Settings')
      settings.focus()
      await user.keyboard('{Enter}')
      const heading = await screen.findByRole('heading', { name: 'Settings', level: 1 })
      await waitFor(() => expect(document.activeElement).toBe(heading))
      expect(heading.getAttribute('tabindex')).toBe('-1')
      expect(settings.getAttribute('aria-current')).toBe('page')
      expect((await navButton('Library')).getAttribute('aria-current')).toBeNull()
      expect(settings.getAttribute('title')).toBe('Settings (Ctrl+5)')
      expect((await navButton('Study')).getAttribute('title')).toBe('Study (Ctrl+3)')
    })

    it('focuses a heading that appears after the screen loads, unless focus has moved on', async () => {
      const main = document.createElement('main')
      const other = document.createElement('button')
      document.body.append(main, other)
      const stop = focusScreen(main)
      expect(document.activeElement).toBe(main)
      const h1 = document.createElement('h1')
      main.append(h1)
      await waitFor(() => expect(document.activeElement).toBe(h1))
      expect(h1.getAttribute('tabindex')).toBe('-1')
      stop()

      main.replaceChildren()
      focusScreen(main)
      other.focus()
      main.append(document.createElement('h1'))
      await settle()
      expect(document.activeElement).toBe(other)
      main.remove()
      other.remove()
    })

    it('moves from a focused main area to the new heading, and leaves neither focusable once focus moves on', async () => {
      const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
      const main = document.createElement('main')
      const button = document.createElement('button')
      main.append(button)
      document.body.append(main)
      focusScreen(main)()
      expect(document.activeElement).toBe(main)
      // The next screen's heading is already there: the landing main area doesn't count as the screen's own focus.
      const h1 = document.createElement('h1')
      main.prepend(h1)
      focusScreen(main)
      expect(document.activeElement).toBe(h1)
      expect(main.hasAttribute('tabindex')).toBe(false)
      button.focus()
      expect(h1.hasAttribute('tabindex')).toBe(false)
      hasFocus.mockRestore()
      main.remove()
    })

    it('keeps number keys choosing options after a screen that landed focus on the main area', async () => {
      const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
      const card = mcqCard({ id: 'm1', question: 'When did the war end?' })
      stubApi(
        screens({
          'cards:list': () => [card],
          'study:due': () => [{ card, due_at: '2026-01-01T00:00:00.000Z', choices: ['1945', '1918'] }]
        })
      )
      const user = userEvent.setup()
      mount()
      // The card page has no heading while it loads (here it never loads), so focus lands on the main area.
      await user.click(await screen.findByText('When did the war end?'))
      const main = document.querySelector('main')!
      await waitFor(() => expect(document.activeElement).toBe(main))
      await user.keyboard('{Control>}3{/Control}')
      await user.click(await screen.findByRole('button', { name: /^Start session/ }))
      const question = await screen.findByText('When did the war end?')
      expect(main.hasAttribute('tabindex')).toBe(false)
      // Clicking plain text leaves nothing in particular focused, so the number keys still choose.
      await user.click(question)
      expect(document.activeElement).not.toBe(main)
      await user.keyboard('2')
      await waitFor(() => expect((screen.getByRole('radio', { name: /1918/ }) as HTMLInputElement).getAttribute('aria-checked')).toBe('true'))
      hasFocus.mockRestore()
    })

    it('opens the shortcuts help from the sidebar Shortcuts button and returns focus to it', async () => {
      stubApi(screens())
      const user = userEvent.setup()
      mount()
      const button = within(await sidebar()).getByRole('button', { name: /^Shortcuts/ })
      expect(button.closest('.nav-foot')).toBeTruthy()
      button.focus()
      await user.keyboard('{Enter}')
      expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy()
      await user.keyboard('{Escape}')
      expect(document.activeElement).toBe(button)
    })

    it('Dismiss on the Library flash puts focus on the pane heading', async () => {
      stubApi(screens({ 'cards:list': () => [mcqCard({ id: 'm1', question: 'When did the war end?' })], 'cards:export': () => ({ saved: true, count: 1 }) }))
      const user = userEvent.setup()
      mount()
      const exportButton = await screen.findByRole('button', { name: 'Export 1 card…' })
      exportButton.focus()
      await user.keyboard('{Enter}')
      const status = await screen.findByRole('status')
      expect(status.textContent).toContain('Exported 1 card')
      await user.tab()
      expect(document.activeElement).toBe(within(status).getByRole('button', { name: 'Dismiss' }))
      await user.keyboard('{Enter}')
      await waitFor(() => expect(screen.queryByText('Exported 1 card')).toBeNull())
      const heading = screen.getByRole('heading', { level: 1, name: 'All decks' })
      await waitFor(() => expect(document.activeElement).toBe(heading))
    })

    it('after the setup wizard\'s Finish, focus is on the first screen\'s heading', async () => {
      let complete = false
      const ok = (['marker', 'generator', 'appeal'] as const).map((target) => ({ target, ok: true, message: 'ok' }))
      stubApi(
        screens({
          'config:get': () => appConfig({ setupComplete: complete }),
          'config:save': (c) => {
            complete = c.setupComplete
            return c
          },
          'config:test': () => ok
        })
      )
      const user = userEvent.setup()
      mount()
      const next = async () => {
        screen.getByRole('button', { name: 'Next' }).focus()
        await user.keyboard('{Enter}')
      }
      await screen.findByRole('heading', { name: 'Set up Viva Recall' })
      await next()
      await next()
      screen.getByRole('button', { name: 'Test connections' }).focus()
      await user.keyboard('{Enter}')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')).toBe(false))
      await next()
      screen.getByRole('button', { name: 'Finish' }).focus()
      await user.keyboard('{Enter}')
      const heading = await screen.findByRole('heading', { level: 1, name: 'All decks' })
      await waitFor(() => expect(document.activeElement).toBe(heading))
    })

    it('leaves focus alone when the app opens', async () => {
      stubApi(screens())
      mount()
      await sidebar()
      await settle()
      expect(document.activeElement).toBe(document.body)
    })

    describe('restore notice on the opening screen', () => {
      const notice = { at: '2026-11-27T09:00:00.000Z', missingImages: 3 }
      const withNotice = (state: { notice: typeof notice | null }) =>
        screens({
          'backup:list': () => ({ backups: [], lastFailure: null, restoreNotice: state.notice }),
          'backup:dismissRestoreNotice': () => {
            state.notice = null
          }
        })

      it('shows on the Library and is announced, without taking focus or leaving the Library', async () => {
        stubApi(withNotice({ notice }))
        mount()
        const text = await screen.findByText(/^3 images in this backup could not be found/)
        await settle()
        expect(text.textContent).toContain('Cards that use them show a missing-image placeholder.')
        expect(document.activeElement).toBe(document.body)
        expect(screen.getByRole('heading', { level: 1, name: 'All decks' })).toBeTruthy()
        expect(screen.getByTestId('app-announcement').textContent).toBe('3 images in this backup could not be found. Cards that use them show a missing-image placeholder.')
      })

      it('Dismiss from the keyboard forgets it and puts focus on the Library heading', async () => {
        const state = { notice: notice as typeof notice | null }
        const api = stubApi(withNotice(state))
        const user = userEvent.setup()
        mount()
        await screen.findByText(/^3 images in this backup could not be found/)
        const dismiss = screen.getByRole('button', { name: 'Dismiss' })
        dismiss.focus()
        await user.keyboard('{Enter}')
        await waitFor(() => expect(document.querySelector('.app-restore-notice')).toBeNull())
        expect(api.callsTo('backup:dismissRestoreNotice')).toHaveLength(1)
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'All decks' })))
      })

      it('shows only on the Library, and a dismissal in Settings is picked up on the way back', async () => {
        const state = { notice: notice as typeof notice | null }
        stubApi(withNotice(state))
        const user = userEvent.setup()
        mount()
        await screen.findByText(/^3 images in this backup could not be found/)
        await user.click(await navButton('Write cards'))
        await screen.findByRole('heading', { name: 'Write cards' })
        expect(document.querySelector('.app-restore-notice')).toBeNull()
        state.notice = null
        await user.click(await navButton('Library'))
        await screen.findByRole('heading', { level: 1, name: 'All decks' })
        await settle()
        expect(document.querySelector('.app-restore-notice')).toBeNull()
      })

      const shownNotice = () => waitFor(() => expect(document.querySelector('.app-restore-notice')).toBeTruthy())

      it('is announced once, not again on a second Library visit', async () => {
        stubApi(withNotice({ notice }))
        const user = userEvent.setup()
        mount()
        await shownNotice()
        await settle()
        await user.click(await navButton('Write cards'))
        await screen.findByRole('heading', { name: 'Write cards' })
        await user.click(await navButton('Library'))
        await shownNotice()
        await settle()
        const entries = [...screen.getByTestId('app-announcement').children].map((e) => e.textContent)
        expect(entries).toEqual(['3 images in this backup could not be found. Cards that use them show a missing-image placeholder.'])
      })

      it('clears a failed Dismiss error when the Library is entered again', async () => {
        stubApi(screens({ 'backup:list': () => ({ backups: [], lastFailure: null, restoreNotice: notice }), 'backup:dismissRestoreNotice': () => ipcError('disk full') }))
        const user = userEvent.setup()
        mount()
        await shownNotice()
        screen.getByRole('button', { name: 'Dismiss' }).focus()
        await user.keyboard('{Enter}')
        expect(await screen.findByText('disk full')).toBeTruthy()
        await user.click(await navButton('Write cards'))
        await screen.findByRole('heading', { name: 'Write cards' })
        await user.click(await navButton('Library'))
        await shownNotice()
        await settle()
        expect(screen.queryByText('disk full')).toBeNull()
      })

      it('shows nothing when no restore missed images', async () => {
        stubApi(withNotice({ notice: null }))
        mount()
        await screen.findByRole('heading', { level: 1, name: 'All decks' })
        await settle()
        expect(screen.queryByText(/could not be found/)).toBeNull()
        expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
      })
    })
  })
})

describe('App deck package import summary', () => {
  const PLAN = {
    noteTypes: [],
    toImport: 2,
    suspended: 0,
    history: { cards: 1, reviews: 3 },
    skipped: { cloze: 0, reverseOnly: 0, invalid: 0, duplicate: 0, missingNoteType: 0, noCards: 0 },
    skippedCards: { reverse: 0, extraTemplates: 0 },
    skipReasons: [],
    newDecks: [],
    needsFallback: false,
    tags: { distinct: 0, dropped: 0 },
    media: { images: 0, tooLarge: 0, unsupported: 0, damaged: 0, missing: 0, sounds: 0, formattingDropped: 0 },
    sample: []
  }

  const DONE = { imported: 2, deckIds: [], duplicates: 0, suspended: 0, reviews: 3, reviewsDropped: 0, images: 0 }

  /** Starts a package import on the Library, leaves for Write cards mid-commit, and returns its finish. */
  async function importAway(user: ReturnType<typeof userEvent.setup>, commits: ((v: unknown) => void)[]) {
    await user.click(await screen.findByRole('button', { name: /^Import$/ }))
    await user.click(await screen.findByRole('button', { name: 'Choose deck package…' }))
    await user.click(await screen.findByRole('button', { name: 'Import as self-marked' }))
    await user.keyboard('{Control>}2{/Control}')
    await screen.findByRole('heading', { name: 'Write cards' })
    const finish = commits[commits.length - 1]
    await act(async () => finish(DONE))
    await settle()
  }

  const importStubs = (commits: ((v: unknown) => void)[], over: ApiStubs = {}) =>
    stubs({
      'cards:list': () => [mcqCard()],
      'cards:since': () => [],
      'packageImport:open': () => ({ fileName: 'deck.apkg', plan: PLAN }),
      'packageImport:commit': () => new Promise((r) => commits.push(r)),
      'packageImport:cancel': () => undefined,
      ...over
    })

  const entries = () => [...screen.getByTestId('app-announcement').children].map((e) => e.textContent)

  it('announces each of two identical summaries finishing away from the Library', async () => {
    const commits: ((v: unknown) => void)[] = []
    stubApi(importStubs(commits))
    const user = userEvent.setup()
    mount()
    await importAway(user, commits)
    expect(entries()).toHaveLength(1)
    await user.click(within(await sidebar()).getByRole('button', { name: 'Library' }))
    await screen.findByText(/^Imported 2 cards/)
    await importAway(user, commits)
    const all = entries()
    expect(all).toHaveLength(2)
    expect(all[0]).toMatch(/^Deck package import finished\. Imported 2 cards/)
    expect(all[1]).toBe(all[0])
  })

  it('announces the restore notice alongside an import summary, never in its place', async () => {
    const commits: ((v: unknown) => void)[] = []
    const state = { notice: null as { at: string; missingImages: number } | null }
    stubApi(importStubs(commits, { 'backup:list': () => ({ backups: [], lastFailure: null, restoreNotice: state.notice }) }))
    const user = userEvent.setup()
    mount()
    await importAway(user, commits)
    state.notice = { at: '2026-11-27T09:00:00.000Z', missingImages: 3 }
    await user.click(within(await sidebar()).getByRole('button', { name: 'Library' }))
    await waitFor(() => expect(document.querySelector('.app-restore-notice')).toBeTruthy())
    await settle()
    const all = entries()
    expect(all).toHaveLength(2)
    expect(all[0]).toMatch(/^Deck package import finished\. Imported 2 cards/)
    expect(all[1]).toMatch(/^3 images in this backup could not be found/)
  })

  it('refuses Choose on a Library visit mid-commit with a readable message, then shows the commit’s summary', async () => {
    const commits: ((v: unknown) => void)[] = []
    let opens = 0
    stubApi(
      importStubs(commits, {
        'packageImport:open': () =>
          ++opens === 1
            ? { fileName: 'deck.apkg', plan: PLAN }
            : ipcError('A deck package (.apkg) import is still being committed. Wait for it to finish, then choose a package again.', 'busy')
      })
    )
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('button', { name: /^Import$/ }))
    await user.click(await screen.findByRole('button', { name: 'Choose deck package…' }))
    await user.click(await screen.findByRole('button', { name: 'Import as self-marked' }))
    await user.keyboard('{Control>}2{/Control}')
    await screen.findByRole('heading', { name: 'Write cards' })
    await user.click(within(await sidebar()).getByRole('button', { name: 'Library' }))
    await user.click(await screen.findByRole('button', { name: /^Import$/ }))
    const choose = await screen.findByRole('button', { name: 'Choose deck package…' })
    choose.focus()
    await user.keyboard('{Enter}')
    expect((await screen.findByRole('alert')).textContent).toMatch(/still being committed/)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose deck package…' })))
    await act(async () => commits[0](DONE))
    const flash = await screen.findByText(/^Imported 2 cards · marked as self-marked · 3 review history entries kept/)
    expect(flash.closest('[role="status"]')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: 'All decks' })).toBeTruthy()
  })

  it('never navigates when a commit finishes on another screen: it announces, and the next Library visit shows it', async () => {
    let finish: (v: unknown) => void = () => undefined
    stubApi(
      stubs({
        'cards:list': () => [mcqCard()],
        'cards:since': () => [],
        'packageImport:open': () => ({ fileName: 'deck.apkg', plan: PLAN }),
        'packageImport:commit': () => new Promise((r) => (finish = r)),
        'packageImport:cancel': () => undefined
      })
    )
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('button', { name: /^Import$/ }))
    await user.click(screen.getByRole('button', { name: 'Choose deck package…' }))
    await user.click(await screen.findByRole('button', { name: 'Import as self-marked' }))
    // Leave for Write cards mid-commit and start typing a draft.
    await user.keyboard('{Control>}2{/Control}')
    const question = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
    await waitFor(() => expect(document.activeElement).toBe(question))
    await user.keyboard('A draft in progress')
    await act(async () => finish({ imported: 2, deckIds: [], duplicates: 0, suspended: 0, reviews: 3, reviewsDropped: 0, images: 0 }))
    await settle()
    expect(screen.getByRole('heading', { name: 'Write cards' })).toBeTruthy()
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('A draft in progress')
    expect(document.activeElement).toBe(screen.getByLabelText('Question'))
    expect(screen.getByTestId('app-announcement').textContent).toMatch(/^Deck package import finished\. Imported 2 cards · marked as self-marked · 3 review history entries kept/)
    expect(screen.queryByText(/^Imported 2 cards/)).toBeNull()

    await user.click(within(await sidebar()).getByRole('button', { name: 'Library' }))
    const flash = await screen.findByText(/^Imported 2 cards · marked as self-marked · 3 review history entries kept/)
    expect(flash.closest('[role="status"]')).toBeTruthy()
  })
})
