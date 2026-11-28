import { SafetyBackupError } from './db/connection'

/** What the learner chose on the safety-backup error: try opening again, or quit. */
export type SafetyBackupChoice = 'retry' | 'quit'

/**
 * Opens the app's data with `open`, asking `ask` what to do each time it fails for want of a safety backup (see
 * `SafetyBackupError`): Retry opens again (the backup and its check run again), Quit gives up and returns null. Any
 * other error is thrown as it is.
 */
export function openWithSafetyRetry<T>(open: () => T, ask: (e: SafetyBackupError) => SafetyBackupChoice): T | null {
  for (;;) {
    try {
      return open()
    } catch (e) {
      if (!(e instanceof SafetyBackupError)) throw e
      if (ask(e) === 'quit') return null
    }
  }
}

/** The safety-backup error as a message box: title, message, details, and its buttons (Retry first, the default). */
export function safetyBackupDialog(e: SafetyBackupError, backupsDir: string) {
  return {
    type: 'error' as const,
    title: 'Viva Recall',
    message: e.message,
    detail: `${e.reason}.\n\nYour cards and history are unchanged. Check that the backups folder can be written and the disk has free space, then choose Retry.\n\nBackups folder: ${backupsDir}`,
    buttons: ['Retry', 'Quit'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  }
}
