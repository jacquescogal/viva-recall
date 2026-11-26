import { chatHasRoom } from '@shared/ipc'

/**
 * What happens to the question rework pane on Write cards and in multiple-choice card detail.
 * The pane belongs to the question it was opened for, so anything that changes or replaces that
 * question closes it, except choosing a rewording, which hands the question back and then closes.
 */
export type ReworkPaneEvent<T> =
  /** Fix with assistant was pressed for an unclear-question decline. */
  | { type: 'open'; rework: T }
  /** The pane's Close button. */
  | { type: 'close' }
  /** The user chose a rewording; the screen puts it in the draft itself (not as an edit). */
  | { type: 'accept' }
  /** The user typed in the question box. */
  | { type: 'questionEdit' }
  /** Write cards' card type switch; a no-op when the type stays the same. */
  | { type: 'modeSwitch'; from: string; to: string }
  /** Card detail: the card reloaded, so the draft the pane writes to was replaced. */
  | { type: 'cardReload' }
  /** Write cards: the card was submitted and the draft cleared. */
  | { type: 'submit' }

/** The pane's state after `event`: the open rework, or null when it is closed. */
export function reworkPane<T>(state: T | null, event: ReworkPaneEvent<T>): T | null {
  switch (event.type) {
    case 'open':
      return event.rework
    case 'modeSwitch':
      return event.from === event.to ? state : null
    case 'close':
    case 'accept':
    case 'questionEdit':
    case 'cardReload':
    case 'submit':
      return null
  }
}

export const REWORK_TOO_LONG = 'This conversation is too long to continue. Close it and press Fix with assistant again to start a new one.'

/** Whether one more message may be sent in the rework chat: null if so, else the notice to show instead. */
export function reworkSendBlocked(transcript: readonly unknown[]): string | null {
  return chatHasRoom(transcript) ? null : REWORK_TOO_LONG
}

/** What happens to the rework chat's too-long notice. */
export type ReworkNoticeEvent =
  /** The user pressed send with this transcript so far; blocked sends show the notice. */
  | { type: 'send'; transcript: readonly unknown[] }
  /** A send went through and the assistant answered. */
  | { type: 'sent' }
  /** The conversation started afresh. */
  | { type: 'reset' }

/** The too-long notice after `event`: the notice to show, or null when none. */
export function reworkNotice(notice: string | null, event: ReworkNoticeEvent): string | null {
  switch (event.type) {
    case 'send':
      return reworkSendBlocked(event.transcript) ?? notice
    case 'sent':
    case 'reset':
      return null
  }
}
