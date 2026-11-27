import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { anyDialogOpen, Dialog } from './Dialog'
import { ShortcutsHelp } from './ShortcutsHelp'

function Host({ onWindowKey = () => undefined }: { onWindowKey?: (k: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div onKeyDown={(e) => onWindowKey(e.key)}>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <Dialog title="Settings help" onClose={() => setOpen(false)}>
          <button>First</button>
          <button disabled>Disabled</button>
          <input aria-label="Middle" />
          <button>Last</button>
        </Dialog>
      )}
    </div>
  )
}

describe('Dialog', () => {
  it('is a labelled modal with focus on its first control', async () => {
    const user = userEvent.setup()
    render(<Host />)
    expect(anyDialogOpen()).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    const dialog = screen.getByRole('dialog', { name: 'Settings help' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(anyDialogOpen()).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
  })

  it('keeps Tab and Shift+Tab inside, wrapping at both ends', async () => {
    const user = userEvent.setup()
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByLabelText('Middle'))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Last' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Last' }))
  })

  it('closes on Esc and returns focus to the element focused before', async () => {
    const user = userEvent.setup()
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(anyDialogOpen()).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open' }))
  })

  it('closes on a backdrop click but not on a click inside', async () => {
    const user = userEvent.setup()
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.click(screen.getByRole('button', { name: 'Last' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    await user.click(document.querySelector('.dialog-backdrop')!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps keys typed in it from reaching window listeners', async () => {
    const onWindow = vi.fn()
    window.addEventListener('keydown', onWindow)
    const user = userEvent.setup()
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.keyboard('a{Escape}')
    window.removeEventListener('keydown', onWindow)
    expect(onWindow).not.toHaveBeenCalled()
  })
})

describe('ShortcutsHelp', () => {
  it('lists the sidebar sections with their keys, then each screen', () => {
    render(<ShortcutsHelp sections={['Library', 'Write cards', 'Study', 'Exam', 'Settings']} onClose={() => undefined} mac={false} />)
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
    const groups = [...dialog.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'))
    expect(groups).toEqual(['Everywhere', 'Library', 'Card page', 'Write cards', 'Study', 'Exam', 'Dispute a mark', 'Settings'])
    const everywhere = screen.getByRole('region', { name: 'Everywhere' })
    expect(everywhere.textContent).toContain('Ctrl+3Go to Study')
    expect(everywhere.textContent).toContain('?Show keyboard shortcuts')
    expect(screen.getByRole('region', { name: 'Shortcut list' })).toBe(document.activeElement)
  })
})
