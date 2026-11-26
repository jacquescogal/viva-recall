import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { focusableIn } from './keyboard'

export { anyDialogOpen } from './keyboard'

/**
 * The app's modal dialog. Render it only while it is open: `{open && <Dialog title="…" onClose={…}>…</Dialog>}`.
 *
 * - It is a labelled modal (`role="dialog"`, `aria-modal`, named by its `title`), drawn over the app.
 * - On open, focus moves to its first control (or the dialog itself when it has none); Tab and Shift+Tab
 *   wrap within it.
 * - Esc, or a click on the backdrop, calls `onClose`. On close, focus returns to the element that had focus
 *   when it opened, if that is still on the page.
 * - While it is open, every `useKey` screen listener and the app's global shortcuts are suspended, and no
 *   key pressed inside it reaches a window listener.
 */
export function Dialog({ title, onClose, children, className }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const el = panel.current
    if (el) (focusableIn(el)[0] ?? el).focus()
    return () => {
      if (opener && opener !== document.body && opener.isConnected) opener.focus()
    }
  }, [])

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Keys typed in the dialog belong to it: no screen listener on window sees them.
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'Tab') {
      const el = panel.current
      if (!el) return
      const all = focusableIn(el)
      if (!all.length) {
        e.preventDefault()
        return
      }
      const first = all[0]
      const last = all[all.length - 1]
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === el)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (at === last || !el.contains(at))) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  return createPortal(
    <div
      className="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={panel}
        className={`dialog${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="dialog-title">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body
  )
}
