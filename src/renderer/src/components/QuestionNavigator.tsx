import { useEffect, useId, useRef, useState } from 'react'
import { toPlainText } from '@shared/richText'
import { listMove, snippet } from '../exam'
import { progressText } from './SessionProgress'

export interface NavigatorItem {
  position: number
  question: string
  answered: boolean
  flagged: boolean
}

/** The screen-reader name of a navigator row, e.g. "3. What is ATP? — answered, flagged". */
export function itemLabel(q: NavigatorItem): string {
  const marks = [q.answered ? 'answered' : 'unanswered', ...(q.flagged ? ['flagged'] : [])]
  return `${q.position + 1}. ${snippet(toPlainText(q.question))} — ${marks.join(', ')}`
}

/**
 * The exam's question navigator: a "Question i of n ▾" button (it takes the place of the progress
 * tracker's text, so it keeps the `session-progress-text` class) opening a list of every question with
 * answered (●/○) and flagged (⚑) marks. Keyboard: Enter, Space or ↓ on the button opens it; ↑ ↓ Home End
 * move, Enter jumps, Escape closes back to the button, Tab closes. The list owns those keys while open, so
 * they never reach the question's number-key and Enter handlers.
 */
export function QuestionNavigator({
  items,
  current,
  onJump
}: {
  items: readonly NavigatorItem[]
  /** 0-based position of the question shown. */
  current: number
  onJump: (position: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(current)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const optionId = (p: number) => `${id}-q${p}`

  const show = () => {
    setHi(current)
    setOpen(true)
  }
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) button.current?.focus()
  }
  const jump = (p: number) => {
    setOpen(false)
    onJump(p)
  }

  useEffect(() => {
    if (open) list.current?.focus()
  }, [open])
  useEffect(() => {
    if (open) document.getElementById(optionId(hi))?.scrollIntoView?.({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hi])

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      show()
    }
  }
  const onListKey = (e: React.KeyboardEvent) => {
    const to = listMove(items.length, hi, e.key)
    if (to !== null) {
      e.preventDefault()
      setHi(to)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!e.repeat) jump(items[hi].position)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close(true)
    } else if (e.key === 'Tab') {
      close(false)
    }
  }

  return (
    <div
      className="qnav"
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="session-progress-text qnav-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={onButtonKey}
      >
        {progressText(current + 1, items.length)}
        <span className="caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          className="qnav-list"
          role="listbox"
          aria-label="Questions"
          tabIndex={-1}
          aria-activedescendant={optionId(hi)}
          onKeyDown={onListKey}
        >
          {items.map((q, k) => (
            <li
              key={q.position}
              id={optionId(k)}
              role="option"
              aria-selected={q.position === current}
              aria-label={itemLabel(q)}
              className={`qnav-row${k === hi ? ' hi' : ''}${q.position === current ? ' current' : ''}`}
              // Keep focus in the list, so the click lands before blur closes it.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(k)}
              onClick={() => jump(q.position)}
            >
              <span className="qnav-num">{q.position + 1}</span>
              <span className="qnav-snippet">{snippet(toPlainText(q.question))}</span>
              <span className="qnav-marks" aria-hidden="true">
                {q.flagged && <span className="qnav-flag">⚑</span>}
                <span className={`qnav-dot${q.answered ? ' on' : ''}`}>{q.answered ? '●' : '○'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
