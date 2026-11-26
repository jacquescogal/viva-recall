import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import { appConfig } from '../testing/fixtures'
import { THEME_STORAGE_KEY } from '../theme'
import { SetupScreen } from './Setup'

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
