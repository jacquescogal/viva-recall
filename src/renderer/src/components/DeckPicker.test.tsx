import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import { deck } from '../testing/fixtures'
import { DeckPicker } from './DeckPicker'
import { useInlinePanel } from './keyboard'

const decks = [deck({ id: 'bio', name: 'Biology' }), deck({ id: 'chem', name: 'Chemistry' }), deck({ id: 'phys', name: 'Physics' })]

function Multi({ onChange }: { onChange?: (ids: string[]) => void }) {
  const [value, setValue] = useState<string[]>([])
  return (
    <>
      <DeckPicker
        mode="multi"
        value={value}
        onChange={(ids) => {
          setValue(ids)
          onChange?.(ids)
        }}
      />
      <button>After</button>
    </>
  )
}

function Single({ onChange }: { onChange: (id: string | null) => void }) {
  const [value, setValue] = useState<string | null>(null)
  return (
    <>
      <DeckPicker
        mode="single"
        value={value}
        onChange={(id) => {
          setValue(id)
          onChange(id)
        }}
      />
      <button>After</button>
    </>
  )
}

const setup = (ui: React.ReactElement) => {
  stubApi({ 'decks:list': () => decks, 'decks:stats': () => ({}) })
  render(ui)
}
const trigger = () => document.querySelector<HTMLButtonElement>('.picker-button')!
const searchBox = () => screen.getByPlaceholderText('Search decks…')
const option = (name: string) => screen.getByRole('option', { name })

describe('DeckPicker keyboard', () => {
  it('multi: ↓, Space and Esc toggle the highlighted deck, close the list and focus the button', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    setup(<Multi onChange={onChange} />)
    await screen.findByRole('button', { name: /All decks/ })
    trigger().focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(document.activeElement).toBe(searchBox()))
    await screen.findByRole('option', { name: 'Biology' })

    await user.keyboard('{ArrowDown}')
    expect(option('Chemistry').className).toContain('hi')
    await user.keyboard(' ')
    expect(onChange).toHaveBeenLastCalledWith(['chem'])
    expect(option('Chemistry').getAttribute('aria-selected')).toBe('true')
    // Space toggled; it typed nothing.
    expect((searchBox() as HTMLInputElement).value).toBe('')
    await user.keyboard(' ')
    expect(onChange).toHaveBeenLastCalledWith([])
    await user.keyboard(' ')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(trigger())
    expect(trigger().textContent).toContain('Chemistry')
  })

  it('↓ on the closed button opens the list; Home and End go to the ends', async () => {
    const user = userEvent.setup()
    setup(<Multi />)
    await screen.findByRole('button', { name: /All decks/ })
    trigger().focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(document.activeElement).toBe(searchBox()))
    await screen.findByRole('option', { name: 'Biology' })
    await user.keyboard('{End}')
    expect(option('Physics').className).toContain('hi')
    await user.keyboard('{Home}')
    expect(option('Biology').className).toContain('hi')
  })

  it('Space and Home type into the search box while searching, until the user arrows into the list', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    setup(<Multi onChange={onChange} />)
    await user.click(await screen.findByRole('button', { name: /All decks/ }))
    await user.keyboard('i ')
    expect((searchBox() as HTMLInputElement).value).toBe('i ')
    expect(onChange).not.toHaveBeenCalled()
    await user.keyboard('{Backspace}{ArrowDown} ')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('Ctrl+A in the list selects the shown decks', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    setup(<Multi onChange={onChange} />)
    await user.click(await screen.findByRole('button', { name: /All decks/ }))
    await screen.findByRole('option', { name: 'Biology' })
    await user.keyboard('{Control>}a{/Control}')
    expect(onChange).toHaveBeenLastCalledWith(['bio', 'chem', 'phys'])
  })

  it('Tab walks the footer (Clear, Select shown), then closes the list and moves on; Shift+Tab walks back', async () => {
    const user = userEvent.setup()
    setup(<Multi />)
    await user.click(await screen.findByRole('button', { name: /All decks/ }))
    await screen.findByRole('option', { name: 'Biology' })
    // Nothing chosen: Clear is disabled, so Tab goes to Select shown, then out.
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Select shown' }))
    await user.tab()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'After' }))

    // With a deck chosen: search → Clear → Select shown → After, and back.
    await user.click(trigger())
    await screen.findByRole('option', { name: 'Biology' })
    await user.keyboard(' ')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Select shown' }))
    await user.tab({ shift: true })
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(searchBox())
    await user.tab({ shift: true })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(trigger())
  })

  it('Clear works from the keyboard and keeps focus in the list', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    setup(<Multi onChange={onChange} />)
    await user.click(await screen.findByRole('button', { name: /All decks/ }))
    await screen.findByRole('option', { name: 'Biology' })
    await user.keyboard('{ArrowDown} ')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear' }))
    await user.keyboard('{Enter}')
    expect(onChange).toHaveBeenLastCalledWith([])
    expect(screen.getByRole('listbox')).toBeTruthy()
    expect(document.activeElement).toBe(searchBox())
  })

  it('Tab out skips hidden controls', async () => {
    const user = userEvent.setup()
    setup(
      <>
        <DeckPicker mode="single" value={null} onChange={vi.fn()} />
        <button style={{ display: 'none' }}>Gone</button>
        <span style={{ visibility: 'hidden' }}>
          <button>Invisible</button>
        </span>
        <button>Last</button>
      </>
    )
    await user.click(await screen.findByRole('button', { name: /Choose a deck/ }))
    await screen.findByRole('option', { name: 'Biology' })
    await user.tab()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Last' }))
  })

  it('in a dialog, Tab out of the last visible control wraps to the dialog\'s first, never the page', async () => {
    const user = userEvent.setup()
    stubApi({ 'decks:list': () => decks, 'decks:stats': () => ({}) })
    render(
      <>
        <button>Page</button>
        <div role="dialog" aria-modal="true">
          <button>First</button>
          <DeckPicker mode="single" value={null} onChange={vi.fn()} />
          <button style={{ display: 'none' }}>Hidden</button>
        </div>
        <button>Page after</button>
      </>
    )
    await user.click(await screen.findByRole('button', { name: /Choose a deck/ }))
    await screen.findByRole('option', { name: 'Biology' })
    await user.tab()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
  })

  it('single: ↓ then Enter chooses the deck, closes and focuses the button', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    setup(<Single onChange={onChange} />)
    await user.click(await screen.findByRole('button', { name: /Choose a deck/ }))
    await screen.findByRole('option', { name: 'Biology' })
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith('chem')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Chemistry/ }))
  })

  it('Enter and Esc in the list do not reach window shortcuts', async () => {
    const user = userEvent.setup()
    const seen = vi.fn()
    const fn = (e: KeyboardEvent) => seen(e.key)
    window.addEventListener('keydown', fn)
    try {
      setup(<Multi />)
      await user.click(await screen.findByRole('button', { name: /All decks/ }))
      await screen.findByRole('option', { name: 'Biology' })
      await user.keyboard('{Enter}{Escape}')
      expect(seen).not.toHaveBeenCalledWith('Enter')
      expect(seen).not.toHaveBeenCalledWith('Escape')
    } finally {
      window.removeEventListener('keydown', fn)
    }
  })

  it('an auto-opened list lets the enclosing inline panel see its trigger, and focus returns to it on close', async () => {
    const user = userEvent.setup()
    function Panel() {
      const [open, setOpen] = useState(false)
      const ref = useInlinePanel(open, () => setOpen(false))
      return (
        <>
          <button onClick={() => setOpen(true)}>Move to…</button>
          {open && (
            <div ref={ref}>
              <DeckPicker mode="single" value={null} onChange={() => setOpen(false)} autoOpen />
            </div>
          )}
        </>
      )
    }
    setup(<Panel />)
    await user.click(screen.getByRole('button', { name: 'Move to…' }))
    await waitFor(() => expect(document.activeElement).toBe(searchBox()))
    await screen.findByRole('option', { name: 'Biology' })
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move to…' }))
  })
})
