/**
 * The cloze gap shortcut for a Passage textarea, shared by Write cards and a cloze card's Edit card tab (keys and
 * edit rules in `clozeDraft.ts`).
 *
 * The gap is made as one native text edit (`execCommand('insertText')` over the replaced range), so the field's own
 * undo (Ctrl/⌘+Z) takes it back and React sees an ordinary input event. Where the browser can't do that (jsdom, or an
 * engine that drops `execCommand`), the new text goes through `setValue` and the caret is put back once it renders;
 * only undo is lost then.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { clozeKey, insertGap } from './clozeDraft'
import { MAC } from './components/keyboard'

/**
 * Returns the Passage's keydown handler for the gap shortcut: it makes the gap and returns true when the key was the
 * shortcut (the event is then handled), else returns false and leaves the event alone. `value` is the controlled
 * value, `setValue` its setter.
 */
export function useGapShortcut(
  ref: RefObject<HTMLTextAreaElement>,
  value: string,
  setValue: (text: string) => void
): (e: React.KeyboardEvent<HTMLTextAreaElement>) => boolean {
  // The selection to restore once a fallback edit has rendered (the controlled value resets it).
  const pending = useRef<{ start: number; end: number } | null>(null)
  useLayoutEffect(() => {
    const sel = pending.current
    if (!sel || !ref.current) return
    pending.current = null
    ref.current.setSelectionRange(sel.start, sel.end)
  }, [value, ref])

  return (e) => {
    const gap = clozeKey(e, { mac: MAC })
    if (!gap) return false
    e.preventDefault()
    const el = e.currentTarget
    const edit = insertGap(el.value, el.selectionStart, el.selectionEnd, gap)
    el.setSelectionRange(edit.from, edit.to)
    const native = typeof document.execCommand === 'function' && document.execCommand('insertText', false, edit.insert) && el.value === edit.text
    if (native) {
      el.setSelectionRange(edit.start, edit.end)
      return true
    }
    pending.current = { start: edit.start, end: edit.end }
    setValue(edit.text)
    return true
  }
}
