import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { isTypingTarget, landOn, nothingFocused, useBlockHeldEnter, useInlinePanel, useKey } from './keyboard'
import { Dialog } from './Dialog'

const el = (html: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.append(host)
  return host.firstElementChild!
}

describe('isTypingTarget', () => {
  it('is true for text-entry fields, selects, contenteditable and comboboxes', () => {
    expect(isTypingTarget(el('<input>'))).toBe(true)
    expect(isTypingTarget(el('<input type="search">'))).toBe(true)
    expect(isTypingTarget(el('<input type="number">'))).toBe(true)
    expect(isTypingTarget(el('<textarea></textarea>'))).toBe(true)
    expect(isTypingTarget(el('<select><option>a</option></select>'))).toBe(true)
    const editable = el('<div contenteditable="true"></div>') as HTMLElement
    // jsdom doesn't compute isContentEditable.
    Object.defineProperty(editable, 'isContentEditable', { value: true })
    expect(isTypingTarget(editable)).toBe(true)
    expect(isTypingTarget(el('<button role="combobox"></button>'))).toBe(true)
  })

  it('is false for buttons, choice inputs, disabled fields and nothing', () => {
    expect(isTypingTarget(null)).toBe(false)
    expect(isTypingTarget(document.body)).toBe(false)
    expect(isTypingTarget(el('<button></button>'))).toBe(false)
    expect(isTypingTarget(el('<input type="checkbox">'))).toBe(false)
    expect(isTypingTarget(el('<input type="radio">'))).toBe(false)
    expect(isTypingTarget(el('<input type="range">'))).toBe(false)
    expect(isTypingTarget(el('<input disabled>'))).toBe(false)
    expect(isTypingTarget(el('<textarea disabled></textarea>'))).toBe(false)
  })
})

function Panel({ onClose = () => undefined }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  const close = () => {
    onClose()
    setOpen(false)
  }
  const ref = useInlinePanel(open, close)
  return (
    <div>
      <button onClick={() => setOpen(true)}>Rename</button>
      <button>Other</button>
      {open && (
        <div ref={ref}>
          <button>Help</button>
          <input aria-label="New name" />
          <button onClick={close}>Cancel</button>
        </div>
      )}
    </div>
  )
}

describe('useInlinePanel', () => {
  it('focuses the first field on open, closes on Esc and returns focus to the trigger', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Panel onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Rename' }))
    expect(document.activeElement).toBe(screen.getByLabelText('New name'))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('New name')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }))
  })

  it('returns focus to the trigger when closed from a button inside it', async () => {
    const user = userEvent.setup()
    render(<Panel />)
    await user.click(screen.getByRole('button', { name: 'Rename' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }))
  })

  it('closes on Esc with focus back on the trigger, and focus stays on the trigger', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Panel onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Rename' }))
    screen.getByRole('button', { name: 'Rename' }).focus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('New name')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }))
  })

  /** A panel whose field autofocuses (a child) before the hook sees what opened it; `explicit` hands it the trigger. */
  function AutoFocusPanel({ explicit, onClose }: { explicit: boolean; onClose: () => void }) {
    const [open, setOpen] = useState(false)
    const [trigger, setTrigger] = useState<HTMLElement | null>(null)
    const close = () => {
      onClose()
      setOpen(false)
    }
    const ref = useInlinePanel(open, close, explicit ? { trigger } : {})
    return (
      <div>
        <button
          onClick={(e) => {
            setTrigger(e.currentTarget)
            setOpen(true)
          }}
        >
          Delete
        </button>
        <button>Other</button>
        {open && (
          <div ref={ref}>
            <input aria-label="Type the name" autoFocus />
          </div>
        )}
      </div>
    )
  }

  it.each([
    ['given explicitly', true],
    ['not taken from inside the panel', false]
  ])('closes on Esc on its trigger when a field inside took focus first (trigger %s)', async (_name, explicit) => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<AutoFocusPanel explicit={explicit} onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Type the name'))
    screen.getByRole('button', { name: 'Delete' }).focus()
    await user.keyboard('{Escape}')
    if (explicit) {
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete' }))
    } else {
      // Without the trigger the hook knows no trigger at all: Esc on Delete is Esc elsewhere.
      expect(onClose).not.toHaveBeenCalled()
      screen.getByLabelText('Type the name').focus()
      await user.keyboard('{Escape}')
      expect(onClose).toHaveBeenCalledTimes(1)
      // Nothing to return to: focus is not moved to the field that had posed as the trigger.
      expect(screen.queryByLabelText('Type the name')).toBeNull()
    }
  })

  it('ignores Esc while focus is elsewhere on the page', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Panel onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Rename' }))
    screen.getByRole('button', { name: 'Other' }).focus()
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('useKey', () => {
  function Screen({ onKey, inDialog }: { onKey: (k: string) => void; inDialog?: boolean }) {
    const [open, setOpen] = useState(false)
    useKey(true, (e) => onKey(e.key))
    useKey(true, (e) => onKey(`capture:${e.key}`), { capture: true })
    useKey(open && !!inDialog, (e) => onKey(`dialog:${e.key}`), { inDialog: true, capture: true })
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        {open && (
          <Dialog title="Test" onClose={() => setOpen(false)}>
            <button>Inside</button>
          </Dialog>
        )}
      </>
    )
  }

  it('suspends screen listeners, capture phase too, while a dialog is open', async () => {
    const onKey = vi.fn()
    const user = userEvent.setup()
    render(<Screen onKey={onKey} />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.keyboard('x')
    await user.keyboard('{Escape}')
    expect(onKey).not.toHaveBeenCalled()
    // Closed: the listeners are back.
    await user.keyboard('x')
    expect(onKey.mock.calls.map((c) => c[0])).toEqual(['capture:x', 'x'])
  })

  it('keeps listeners marked inDialog running while the dialog is open', async () => {
    const onKey = vi.fn()
    const user = userEvent.setup()
    render(<Screen onKey={onKey} inDialog />)
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.keyboard('x')
    expect(onKey.mock.calls.map((c) => c[0])).toEqual(['dialog:x'])
  })
})

describe('useBlockHeldEnter', () => {
  function Page({ onKey }: { onKey: (tag: string) => void }) {
    useBlockHeldEnter()
    return (
      <div onKeyDown={(e) => onKey((e.target as Element).tagName)}>
        <button>Go</button>
        <input type="checkbox" aria-label="Tick" />
        <input type="radio" aria-label="Choose" />
        <select aria-label="Pick">
          <option>a</option>
        </select>
        <textarea aria-label="Text" />
        <input aria-label="Line" />
      </div>
    )
  }
  const held = (el: Element) => fireEvent.keyDown(el, { key: 'Enter', repeat: true })

  it('blocks held Enter on buttons, checkboxes, radios and selects, but lets it through to text fields', () => {
    const onKey = vi.fn()
    render(<Page onKey={onKey} />)
    held(screen.getByRole('button', { name: 'Go' }))
    held(screen.getByLabelText('Tick'))
    held(screen.getByLabelText('Choose'))
    held(screen.getByLabelText('Pick'))
    expect(onKey).not.toHaveBeenCalled()
    held(screen.getByLabelText('Text'))
    held(screen.getByLabelText('Line'))
    expect(onKey.mock.calls.map((c) => c[0])).toEqual(['TEXTAREA', 'INPUT'])
    // A first (not repeated) Enter is never blocked.
    fireEvent.keyDown(screen.getByLabelText('Pick'), { key: 'Enter' })
    expect(onKey).toHaveBeenLastCalledWith('SELECT')
  })
})

describe('landOn and nothingFocused', () => {
  it('counts the page, the main area and a landing heading as nothing in particular', () => {
    const main = document.createElement('main')
    const h1 = document.createElement('h1')
    const button = document.createElement('button')
    main.append(h1, button)
    document.body.append(main)
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(nothingFocused()).toBe(true)
    landOn(h1)
    expect(document.activeElement).toBe(h1)
    expect(nothingFocused()).toBe(true)
    button.focus()
    expect(nothingFocused()).toBe(false)
    landOn(main)
    expect(nothingFocused()).toBe(true)
    main.remove()
  })

  it('makes the element focusable only while it holds focus, keeping a tabindex it already had', () => {
    // jsdom's window never has focus; the app's window does.
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const main = document.createElement('main')
    const h1 = document.createElement('h1')
    const own = document.createElement('h1')
    own.tabIndex = -1
    const button = document.createElement('button')
    main.append(h1, own, button)
    document.body.append(main)
    for (const el of [main, h1]) {
      landOn(el)
      expect(el.getAttribute('tabindex')).toBe('-1')
      button.focus()
      expect(el.hasAttribute('tabindex')).toBe(false)
      expect(el.hasAttribute('data-focus-landing')).toBe(false)
    }
    landOn(own)
    button.focus()
    expect(own.getAttribute('tabindex')).toBe('-1')
    // No longer a landing spot, so it counts as focused when focused again.
    own.focus()
    expect(nothingFocused()).toBe(false)
    // The window losing focus blurs the landing spot too, but it stays one until focus really moves.
    landOn(h1)
    hasFocus.mockReturnValue(false)
    h1.blur()
    expect(h1.getAttribute('tabindex')).toBe('-1')
    hasFocus.mockReturnValue(true)
    h1.focus()
    expect(nothingFocused()).toBe(true)
    button.focus()
    expect(h1.hasAttribute('tabindex')).toBe(false)
    hasFocus.mockRestore()
    main.remove()
  })
})

describe('useInlinePanel with late content', () => {
  function Late() {
    const [open, setOpen] = useState(false)
    const [ready, setReady] = useState(false)
    const ref = useInlinePanel(open, () => setOpen(false))
    return (
      <div>
        <button
          onClick={() => {
            setOpen(true)
            setTimeout(() => setReady(true), 30)
          }}
        >
          Move
        </button>
        {open && <div ref={ref}>{ready && <input aria-label="Target deck" />}</div>}
      </div>
    )
  }

  it('focuses the first field once it renders', async () => {
    const user = userEvent.setup()
    render(<Late />)
    await user.click(screen.getByRole('button', { name: 'Move' }))
    const field = await screen.findByLabelText('Target deck')
    await waitFor(() => expect(document.activeElement).toBe(field))
  })
})
