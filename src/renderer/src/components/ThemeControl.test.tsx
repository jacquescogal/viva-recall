import { StrictMode } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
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
  it('sends the saved choice to main exactly once on mount under StrictMode', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    const api = stubApi({ 'appearance:setTheme': () => undefined })
    mount()
    await waitFor(() => expect(api.callsTo('appearance:setTheme')).toEqual([['dark']]))
    // Let any second StrictMode effect pass run before checking nothing more was sent.
    await settle()
    expect(api.callsTo('appearance:setTheme')).toEqual([['dark']])
  })

  it('sends each pick once', async () => {
    const api = stubApi({ 'appearance:setTheme': () => undefined })
    const user = userEvent.setup()
    mount()
    await waitFor(() => expect(api.callsTo('appearance:setTheme')).toEqual([['system']]))

    await user.click(screen.getByRole('radio', { name: 'Light' }))
    expect(api.callsTo('appearance:setTheme')).toEqual([['system'], ['light']])
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    await user.click(screen.getByRole('radio', { name: 'System' }))
    expect(api.callsTo('appearance:setTheme')).toEqual([['system'], ['light'], ['system']])
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')
  })
})
