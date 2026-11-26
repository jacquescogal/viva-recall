import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { App } from './App'
import { stubApi, type ApiStubs } from './testing/api'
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
    expect(within(await row('Being fixed?')).queryByText('needs attention')).toBeNull()
    expect(within(await row('Being fixed?')).queryByText('Hard to mark')).toBeNull()
    expect(within(await row('Imported?')).getByText('queued')).toBeTruthy()
    expect(within(nav).getByRole('button', { name: /Library/ }).textContent).toBe('Library1 !')
    expect(screen.getByText(/1 card needs attention/)).toBeTruthy()

    list = list.map((c) => (c.id === 'b' ? { ...c, status: 'ready', status_reason: null, fixing: null, fixing_since: null } : c))
    act(() => api.emit(EVENTS.cardsChanged, 'b'))
    await waitFor(async () => expect(within(await row('Being fixed?')).getByText('ready')).toBeTruthy())
    expect(within(await row('Being fixed?')).queryByText('Fixing…')).toBeNull()
  })
})
