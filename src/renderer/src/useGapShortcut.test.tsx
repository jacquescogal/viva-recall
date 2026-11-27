import { useRef, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useGapShortcut } from './useGapShortcut'

function Passage({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  const gapKey = useGapShortcut(ref, value, setValue)
  return <textarea aria-label="Passage" ref={ref} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => void gapKey(e)} />
}

const field = () => screen.getByLabelText('Passage') as HTMLTextAreaElement
const gap = (el: HTMLElement, extra: Partial<KeyboardEventInit> = {}) => fireEvent.keyDown(el, { key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true, ...extra })

describe('useGapShortcut', () => {
  const original = document.execCommand
  afterEach(() => {
    document.execCommand = original
  })

  it('makes the gap as one native insertText edit over the trimmed selection, so the field can undo it', () => {
    // Stands in for the browser: replace the selection and fire an input event, as Chromium does.
    const exec = vi.fn((command: string, _ui?: boolean, text?: string) => {
      const el = document.activeElement as HTMLTextAreaElement
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      const at = el.selectionStart
      setter.call(el, el.value.slice(0, at) + text + el.value.slice(el.selectionEnd))
      el.setSelectionRange(at + text!.length, at + text!.length)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return command === 'insertText'
    })
    document.execCommand = exec as typeof document.execCommand
    render(<Passage initial="the cell is here" />)
    const el = field()
    el.focus()
    el.setSelectionRange(3, 9)
    gap(el)
    expect(exec).toHaveBeenCalledWith('insertText', false, '{{c1::cell}}')
    expect(el.value).toBe('the {{c1::cell}} is here')
    expect(el.selectionStart).toBe('the {{c1::cell}}'.length)
  })

  it('puts the caret inside an empty gap after a native edit', () => {
    document.execCommand = vi.fn((_c: string, _u?: boolean, text?: string) => {
      const el = document.activeElement as HTMLTextAreaElement
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(el, el.value.slice(0, el.selectionStart) + text + el.value.slice(el.selectionEnd))
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    }) as typeof document.execCommand
    render(<Passage initial="{{c1::a}} b" />)
    const el = field()
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    gap(el)
    expect(el.value).toBe('{{c1::a}} b{{c2::}}')
    expect(el.selectionStart).toBe('{{c1::a}} b{{c2::'.length)
  })

  it('falls back to setting the value and restoring the caret when insertText is not available', () => {
    document.execCommand = vi.fn(() => false) as typeof document.execCommand
    render(<Passage initial="a word b" />)
    const el = field()
    el.focus()
    el.setSelectionRange(2, 6)
    gap(el)
    expect(el.value).toBe('a {{c1::word}} b')
    expect(el.selectionStart).toBe('a {{c1::word}}'.length)
  })

  it('leaves other keys and AltGraph alone', () => {
    const exec = vi.fn(() => true)
    document.execCommand = exec as typeof document.execCommand
    render(<Passage initial="a word" />)
    const el = field()
    el.focus()
    el.setSelectionRange(2, 6)
    fireEvent.keyDown(el, { key: 'c', code: 'KeyC', ctrlKey: true })
    const altGr = new KeyboardEvent('keydown', { key: 'Ć', code: 'KeyC', ctrlKey: true, altKey: true, shiftKey: true, bubbles: true, cancelable: true })
    Object.defineProperty(altGr, 'getModifierState', { value: (k: string) => k === 'AltGraph' })
    fireEvent(el, altGr)
    expect(exec).not.toHaveBeenCalled()
    expect(el.value).toBe('a word')
  })
})
