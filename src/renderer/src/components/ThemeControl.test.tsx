import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { THEME_STORAGE_KEY } from '../theme'
import { ThemeControl } from './ThemeControl'

const mount = () =>
  render(
    <StrictMode>
      <ThemeControl />
    </StrictMode>
  )

describe('ThemeControl', () => {
  it('shows the saved choice and sends nothing to main on mount (the app root does that)', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const api = stubApi({ 'appearance:setTheme': () => undefined })
    mount()
    expect((screen.getByRole('radio', { name: 'Dark' }) as HTMLInputElement).checked).toBe(true)
    // Let any StrictMode effect pass run before checking nothing was sent.
    await settle()
    expect(api.callsTo('appearance:setTheme')).toEqual([])
  })

  it('applies, saves and sends each pick once', async () => {
    const api = stubApi({ 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount()

    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(api.callsTo('appearance:setTheme')).toEqual([['light']])
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')

    await user.click(screen.getByRole('radio', { name: 'System' }))
    expect(api.callsTo('appearance:setTheme')).toEqual([['light'], ['system']])
    expect(document.documentElement.getAttribute('data-theme')).toBeNull()
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')
  })

  it('shows no "Following OS" hint under System', async () => {
    stubApi({ 'appearance:setTheme': () => undefined })
    mount()
    expect((screen.getByRole('radio', { name: 'System' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.queryByText(/Following OS/)).toBeNull()
  })

  it('changes the theme with the arrow keys within its one radio group', async () => {
    const api = stubApi({ 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount()
    const system = screen.getByRole('radio', { name: 'System' }) as HTMLInputElement
    expect(screen.getAllByRole('radio').every((r) => (r as HTMLInputElement).name === 'theme')).toBe(true)
    system.focus()
    await user.keyboard('{ArrowLeft}')
    expect((screen.getByRole('radio', { name: 'Dark' }) as HTMLInputElement).checked).toBe(true)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(api.callsTo('appearance:setTheme')).toEqual([['dark']])
  })
})
