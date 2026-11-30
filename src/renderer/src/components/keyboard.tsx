import { useEffect, useRef, type ReactNode } from 'react'
import { classifyKey, isMac, moveIndex, type KeyAction } from '../keys'

export const MAC = isMac()
/** Written as the shortcuts help writes `MOD+↵` (shortcutKeys): ⌘↵ on macOS, Ctrl+↵ elsewhere. */
export const CONFIRM_HINT = MAC ? '⌘↵' : 'Ctrl+↵'

/** Inline key hint shown inside a button label. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/** Classify a keydown using the app's shared rules. */
export const keyAction = (e: KeyboardEvent | React.KeyboardEvent, guardUntil = 0): KeyAction =>
  classifyKey(e as KeyboardEvent, { mac: MAC, guardUntil, now: performance.now() })

/** Input types that don't take typed text: keys pressed on them are free for shortcuts. */
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'])

/**
 * True when `el` takes typed text, so global shortcuts (section keys, '?', number keys) must leave the key
 * to it: an enabled text-entry input, textarea or select, a contenteditable element, or a combobox.
 * Usage: `if (isTypingTarget(document.activeElement)) return` at the top of a window key handler.
 */
export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false
  if (el instanceof HTMLInputElement) return !el.disabled && !NON_TEXT_INPUTS.has(el.type)
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return !el.disabled
  if (el instanceof HTMLElement && el.isContentEditable) return true
  return el.getAttribute('role') === 'combobox'
}

/** True while a modal dialog (components/Dialog.tsx) is open. */
export const anyDialogOpen = (): boolean => !!document.querySelector('[role="dialog"][aria-modal="true"]')

const FOCUSABLE = [
  'button:not(:disabled)',
  'a[href]',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])'
].join(', ')

/** The keyboard-reachable controls inside `root`, in DOM (Tab) order. */
export const focusableIn = (root: Element): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.closest('[inert], [hidden]'))

/**
 * The first field (input, textarea, select) inside `root`, else its first focusable control other than a panel's
 * Cancel / Close at its top (FormPanel), else that.
 */
export const firstField = (root: Element): HTMLElement | undefined => {
  const all = focusableIn(root)
  return (
    all.find((el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) ??
    all.find((el) => !el.closest('.form-panel-head')) ??
    all[0]
  )
}

/** Marks the heading or main area that `landOn` focused after a screen change. */
const LANDING = 'data-focus-landing'

/**
 * Focuses `el` (a screen's heading or main area) as a landing spot after navigation: focusable from script
 * only while it holds focus. When focus leaves it (not merely the window losing focus), any tabindex this added
 * is removed, so a later click on plain text in the screen leaves nothing focused rather than re-focusing it.
 */
export function landOn(el: HTMLElement) {
  const added = !el.hasAttribute('tabindex')
  if (added) el.tabIndex = -1
  el.setAttribute(LANDING, '')
  const leave = () => {
    // The window losing focus blurs it too; it gets focus back on return, so wait for a real move.
    if (!document.hasFocus()) return
    el.removeEventListener('blur', leave)
    el.removeAttribute(LANDING)
    if (added) el.removeAttribute('tabindex')
  }
  el.addEventListener('blur', leave)
  el.focus({ preventScroll: true })
}

/**
 * True when nothing in particular has focus: the page itself, the main area, or the heading a screen change
 * landed on (see `landOn`). Gate "Enter with nothing focused" style keys on this.
 */
export const nothingFocused = () => {
  const el = document.activeElement
  return !el || el === document.body || el.tagName === 'MAIN' || el.hasAttribute(LANDING)
}

/**
 * Window-level keydown listener, active only while `active` is true. Events another
 * handler already claimed (defaultPrevented, e.g. an open deck picker) are skipped.
 * While a modal dialog is open, screen listeners are suspended so keys pressed in the
 * dialog (Esc above all) reach only the dialog; pass `inDialog: true` for a listener
 * that belongs to the dialog's own content.
 */
export function useKey(active: boolean, handler: (e: KeyboardEvent) => void, opts: { capture?: boolean; inDialog?: boolean } = {}) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!active) return
    const fn = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (!opts.inDialog && anyDialogOpen())) return
      ref.current(e)
    }
    window.addEventListener('keydown', fn, opts.capture)
    return () => window.removeEventListener('keydown', fn, opts.capture)
  }, [active, opts.capture, opts.inDialog])
}

/** An auto-repeated plain Enter from a held key. */
export const isHeldEnter = (e: KeyboardEvent | React.KeyboardEvent) => e.key === 'Enter' && e.repeat && !e.shiftKey

/**
 * A held Enter never activates anything: drop auto-repeated plain Enter presses
 * before any other handler or the browser's native button activation sees them.
 * Text fields (text inputs, textareas, contenteditable, comboboxes) are left alone so held
 * Enter still types newlines there; fields where Enter acts handle held Enter themselves (see
 * `isHeldEnter`). Everything else is blocked: buttons, links, checkboxes, radios and selects.
 */
export function useBlockHeldEnter() {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      const target = e.target as Element | null
      // Only fields where Enter types something keep held Enter: a select types nothing on Enter, and
      // buttons, checkboxes and radios are not typing targets, so a held Enter on any of them is blocked.
      if (isHeldEnter(e) && (!isTypingTarget(target) || target instanceof HTMLSelectElement)) {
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
    if (!row || isTypingTarget(document.activeElement)) return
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

/**
 * Focus handling for an inline panel or form that a trigger button opens in place (rename, move, confirm…).
 * Returns a ref for the panel's container. While `open`:
 * - when it opens, its trigger is remembered — `opts.trigger` when given, else the element that had focus then, unless
 *   that element is already inside the panel (a child's autofocus ran first: no trigger) — and focus moves to the panel's
 *   first field (input, textarea, select), else its first control. If the panel (or its fields) renders a
 *   little after `open` turns true, focusing is retried on the next animation frames (for up to ~1 s);
 * - Esc with focus inside the panel, on its trigger, or on nothing calls `onClose`, unless another handler (a deck
 *   picker, say) already claimed it. Esc on the trigger leaves focus there.
 * When it closes and focus was inside it (or fell to the page as the panel unmounted), focus goes back to the
 * trigger if it is still on the page and enabled. Keep the trigger enabled while the panel is open, or move
 * focus yourself before disabling it.
 *
 * Pass `opts.trigger` when a field inside the panel may take focus before this hook's effect runs (an autoFocus, a
 * child effect): note the button while handling its click or while rendering, and hand it over.
 *
 * Usage: `const panel = useInlinePanel(renaming, () => setRenaming(false))` then `<div ref={panel}>…</div>`.
 */
export function useInlinePanel<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose: () => void,
  opts: { trigger?: HTMLElement | null } = {}
) {
  const ref = useRef<T>(null)
  const close = useRef(onClose)
  close.current = onClose
  /** The element that had focus when the panel opened (its trigger), while it is open. */
  const triggerRef = useRef<HTMLElement | null>(null)
  const given = useRef(opts.trigger)
  given.current = opts.trigger

  useEffect(() => {
    if (!open) return
    const at = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    const trigger = given.current !== undefined ? given.current : at && ref.current?.contains(at) ? null : at
    triggerRef.current = trigger
    let panel: T | null = null
    let frame = 0
    let tries = 0
    // The panel's content may render a little later (loading, a lazy child): retry on the next frames until a
    // field appears, for up to ~1 s, unless focus has meanwhile moved somewhere else on purpose.
    const tryFocus = () => {
      panel = ref.current ?? panel
      const field = panel ? firstField(panel) : undefined
      if (field) return field.focus()
      if (++tries > 60 || (document.activeElement !== trigger && !nothingFocused())) return
      frame = requestAnimationFrame(tryFocus)
    }
    tryFocus()
    return () => {
      cancelAnimationFrame(frame)
      triggerRef.current = null
      const at = document.activeElement
      const lost = !at || at === document.body || (!!panel && panel.contains(at))
      if (lost && trigger?.isConnected && !(trigger as HTMLButtonElement).disabled) trigger.focus()
    }
  }, [open])

  useKey(open, (e) => {
    if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return
    const panel = ref.current
    const at = document.activeElement
    const onTrigger = !!at && at === triggerRef.current
    if (!nothingFocused() && !onTrigger && !(panel && panel.contains(at))) return
    e.preventDefault()
    close.current()
  })

  return ref
}
