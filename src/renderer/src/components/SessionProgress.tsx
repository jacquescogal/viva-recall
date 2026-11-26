import type { ReactNode } from 'react'

/** The visible text and the bar's screen-reader value text, e.g. "Question 3 of 12". */
export function progressText(current: number, total: number): string {
  return `Question ${current} of ${total}`
}

/**
 * The progress tracker shared by Study and Exam: a thin bar filled by `done` out of `total`, with
 * "Question {current} of {total}" on its right. Nothing in it is focusable, so it never changes a
 * screen's keyboard flow.
 *
 * The `progressbar` role sits on the track, not the row: a progressbar's children are presentational,
 * so keeping the text a sibling lets it be a control. `children`, when given, replace the text (e.g. the
 * exam's question navigator); they should keep the `session-progress-text` class. `text`, when given,
 * replaces "Question {current} of {total}" as both the visible and the value text.
 */
export function SessionProgress({
  done,
  current,
  total,
  label = 'Session progress',
  text: textOverride,
  children
}: {
  done: number
  current: number
  total: number
  label?: string
  text?: string
  children?: ReactNode
}) {
  const text = textOverride ?? progressText(current, total)
  const pct = total > 0 ? Math.min(100, Math.max(0, (done / total) * 100)) : 0
  return (
    <div className="session-progress">
      <div
        className="session-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={text}
      >
        <div className="session-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {children ?? <span className="session-progress-text">{text}</span>}
    </div>
  )
}
