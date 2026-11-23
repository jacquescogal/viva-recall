import { useEffect, useRef, type ReactNode } from 'react'
import { classifyKey, isMac, moveIndex, type KeyAction } from '../keys'

export const MAC = isMac()
export const CONFIRM_HINT = MAC ? '⌘↵' : 'Ctrl+↵'

/** Inline key hint shown inside a button label. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/** Classify a keydown using the app's shared rules. */
export const keyAction = (e: KeyboardEvent | React.KeyboardEvent, guardUntil = 0): KeyAction =>
  classifyKey(e as KeyboardEvent, { mac: MAC, guardUntil, now: performance.now() })

const isTextField = (el: Element | null) =>
  !!el && ((el instanceof HTMLTextAreaElement && !el.disabled) || (el instanceof HTMLInputElement && !el.disabled))

/** True when nothing in particular has focus (the page itself). */
export const nothingFocused = () => !document.activeElement || document.activeElement === document.body

/**
 * Window-level keydown listener, active only while `active` is true. Events another
 * handler already claimed (defaultPrevented, e.g. an open deck picker) are skipped.
 */
export function useKey(active: boolean, handler: (e: KeyboardEvent) => void, opts: { capture?: boolean } = {}) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!active) return
    const fn = (e: KeyboardEvent) => {
      if (!e.defaultPrevented) ref.current(e)
    }
    window.addEventListener('keydown', fn, opts.capture)
    return () => window.removeEventListener('keydown', fn, opts.capture)
  }, [active, opts.capture])
}

/** An auto-repeated plain Enter from a held key. */
export const isHeldEnter = (e: KeyboardEvent | React.KeyboardEvent) => e.key === 'Enter' && e.repeat && !e.shiftKey

/**
 * A held Enter never activates anything: drop auto-repeated plain Enter presses
 * before any other handler or the browser's native button activation sees them.
 * Text fields are left alone so held Enter still types newlines elsewhere in the app;
 * fields where Enter acts handle held Enter themselves (see `isHeldEnter`).
 */
export function useBlockHeldEnter() {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (isHeldEnter(e) && !isTextField(e.target as Element | null)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', fn, true)
    return () => window.removeEventListener('keydown', fn, true)
  }, [])
}

/**
 * A row of action buttons driven by ← / → and Enter. Returns a ref for the row
 * container. While active:
 * - ← / → move focus between the row's enabled buttons, in DOM order;
 * - Enter inside the guard window is swallowed so it can't activate the focused button;
 * - 1–4 call `onRate` when given (rating buttons are shown).
 * `focusKey` changes whenever the row's contents change; focus then moves to the
 * button marked `data-default`, or to the row itself when there is none, so a bare
 * Enter activates nothing.
 */
export function useActionRow({
  active,
  guardUntil,
  onRate,
  focusKey
}: {
  active: boolean
  guardUntil: number
  onRate?: (g: 1 | 2 | 3 | 4) => void
  focusKey: unknown
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    const row = ref.current
    if (!row) return
    const def = row.querySelector<HTMLButtonElement>('button[data-default]:not(:disabled)')
    ;(def ?? row).focus()
  }, [active, focusKey])

  useKey(active, (e) => {
    const row = ref.current
    if (!row || isTextField(document.activeElement)) return
    const a = keyAction(e, guardUntil)
    if (e.key === 'Enter' && a === null) {
      e.preventDefault()
      return
    }
    if (a === 'left' || a === 'right') {
      const buttons = [...row.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      const i = moveIndex(buttons.length, buttons.indexOf(document.activeElement as HTMLButtonElement), a)
      if (i >= 0) {
        e.preventDefault()
        buttons[i].focus()
      }
    } else if (a && typeof a === 'object' && onRate) {
      e.preventDefault()
      onRate(a.rate)
    }
  })

  return ref
}
