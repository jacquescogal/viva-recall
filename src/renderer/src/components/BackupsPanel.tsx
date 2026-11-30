import { useRef, useState, type ReactNode } from 'react'
import type { BackupInfo, BackupKind, PickedBackupFile } from '@shared/types'
import { call } from '../api'
import { Dialog } from './Dialog'
import { ErrorNotice, fmtDate, Panel, useAction, useAsync } from './ui'

export const KEEP_DAYS_MIN = 1
export const KEEP_DAYS_MAX = 60

const KIND_LABELS: Record<BackupKind, string> = {
  daily: 'Daily',
  quit: 'On quit',
  manual: 'Manual',
  'pre-migration': 'Before update',
  'pre-restore': 'Before restore'
}

export function kindLabel(kind: BackupKind): string {
  return KIND_LABELS[kind] ?? kind
}

/** 4 KB, 1.2 MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** "3 images in this backup could not be found" (data-backup spec). */
export function missingImagesText(n: number): string {
  return `${n} ${n === 1 ? 'image' : 'images'} in this backup could not be found`
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** What the restore confirmation is about: a listed backup, or a file picked with Restore from file…. */
type RestoreTarget = { kind: 'backup'; backup: BackupInfo } | { kind: 'file'; file: PickedBackupFile }

/**
 * Settings' Backups section: the backups (newest first) with Restore… on each, Back up now, Restore from file…,
 * Open backups folder, the keep-days field (its value lives in the caller's config, saved when the field is left or
 * Enter is pressed in it: `onKeepDaysCommit`) and the last backup failure.
 */
export function BackupsPanel({
  keepDays,
  onKeepDaysChange,
  onKeepDaysCommit,
  saved
}: {
  keepDays: number
  onKeepDaysChange: (days: number) => void
  onKeepDaysCommit?: () => void
  /** The keep-days field's "Saved" line, by the section title. */
  saved?: ReactNode
}) {
  const overview = useAsync(() => call('backup:list'), [])
  // Announced through a status region; cleared when an action starts so a repeated message is announced again.
  const [status, setStatus] = useState('')
  const [target, setTarget] = useState<RestoreTarget | null>(null)
  const [keepText, setKeepText] = useState(String(keepDays))
  const backUpButton = useRef<HTMLButtonElement>(null)
  // Hidden at once on Dismiss; focus moves to Back up now so it doesn't drop to the page with the removed button.
  const [noticeDismissed, setNoticeDismissed] = useState(false)
  const dismissNotice = useAction(async () => {
    await call('backup:dismissRestoreNotice')
    setNoticeDismissed(true)
    backUpButton.current?.focus()
  })
  const runDismissNotice = () => void (dismissNotice.busy || dismissNotice.run())

  const backUp = useAction(async () => {
    setStatus('')
    try {
      const b = await call('backup:create')
      setStatus(`Backup created: ${fmtDate(b.created_at)}.`)
      overview.reload()
    } catch (e) {
      setStatus(`Backup failed: ${errorText(e)}`)
      throw e
    }
  })
  const pick = useAction(async () => {
    const file = await call('backup:pickFile')
    if (file) setTarget({ kind: 'file', file })
  })
  const openFolder = useAction(() => call('backup:openFolder'))
  // Busy buttons stay focusable (a disabled button drops keyboard focus): marked unavailable, presses ignored.
  const runBackUp = () => void (backUp.busy || backUp.run())
  const runPick = () => void (pick.busy || pick.run())
  const runOpenFolder = () => void (openFolder.busy || openFolder.run())

  const setKeep = (text: string) => {
    setKeepText(text)
    const n = Number(text)
    if (text.trim() !== '' && Number.isInteger(n)) onKeepDaysChange(Math.max(KEEP_DAYS_MIN, Math.min(KEEP_DAYS_MAX, n)))
  }

  const backups = overview.data?.backups ?? []
  const failure = overview.data?.lastFailure ?? null
  const restoreNotice = noticeDismissed ? null : (overview.data?.restoreNotice ?? null)
  return (
    <Panel title="Backups" actions={saved}>
      <p className="small muted">
        Copies of your study data are kept on this computer: one a day, one when you quit, and one before each update.
      </p>
      <label className="backups-keep">
        Keep daily backups for (days)
        <input
          className="number-field"
          type="number"
          min={KEEP_DAYS_MIN}
          max={KEEP_DAYS_MAX}
          value={keepText}
          onChange={(e) => setKeep(e.target.value)}
          onBlur={() => {
            setKeepText(String(keepDays))
            onKeepDaysCommit?.()
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            setKeepText(String(keepDays))
            onKeepDaysCommit?.()
          }}
        />
        <span className="small muted">1–60. Manual and before-restore backups are always kept.</span>
      </label>
      <div className="row backups-actions">
        <button ref={backUpButton} className="btn" aria-disabled={backUp.busy || undefined} onClick={runBackUp}>
          {backUp.busy ? 'Backing up…' : 'Back up now'}
        </button>
        <button className="btn" aria-disabled={pick.busy || undefined} onClick={runPick}>
          Restore from file…
        </button>
        <button className="btn" aria-disabled={openFolder.busy || undefined} onClick={runOpenFolder}>
          Open backups folder
        </button>
      </div>
      <p className="small muted backups-status" role="status">
        {status}
      </p>
      {restoreNotice && (
        <div className="notice warn backups-restore-notice">
          <p id="backups-restore-notice">
            {missingImagesText(restoreNotice.missingImages)} (restored {fmtDate(restoreNotice.at)}). Cards that use them show a
            missing-image placeholder.
          </p>
          <button className="btn" aria-describedby="backups-restore-notice" aria-disabled={dismissNotice.busy || undefined} onClick={runDismissNotice}>
            Dismiss
          </button>
        </div>
      )}
      <div role="status" className="backups-failure">
        {failure && (
          <p className="notice bad">
            Last backup problem, {fmtDate(failure.at)}: {failure.message}
          </p>
        )}
      </div>
      <ErrorNotice error={overview.error ?? backUp.error ?? pick.error ?? openFolder.error ?? dismissNotice.error} />
      {overview.data && backups.length === 0 && <p className="muted">No backups yet.</p>}
      {backups.length > 0 && (
        <table className="backups-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Kind</th>
              <th scope="col">Size</th>
              <th scope="col">
                <span className="settings-status">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {backups.map((b) => (
              <tr key={b.name} data-backup={b.name}>
                <td id={`backup-${b.name}`}>{fmtDate(b.created_at)}</td>
                <td>{kindLabel(b.kind)}</td>
                <td>{formatBytes(b.bytes)}</td>
                <td className="backups-row-action">
                  <button className="btn" aria-describedby={`backup-${b.name}`} onClick={() => setTarget({ kind: 'backup', backup: b })}>
                    Restore…
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {target && <RestoreDialog target={target} onClose={() => setTarget(null)} />}
    </Panel>
  )
}

/** Confirms a restore. Cancel comes first so it has focus when the dialog opens. */
function RestoreDialog({ target, onClose }: { target: RestoreTarget; onClose: () => void }) {
  const [restarting, setRestarting] = useState(false)
  const restore = useAction(async () => {
    setRestarting(false)
    if (target.kind === 'backup') await call('backup:restore', target.backup.name)
    else await call('backup:restoreFile')
    setRestarting(true)
  })
  const run = () => void (restore.busy || restarting || restore.run())
  // A restore can't be stopped once it has started: Esc, Cancel and the backdrop do nothing until it ends.
  const locked = restore.busy || restarting
  const close = () => {
    if (!locked) onClose()
  }
  const when = target.kind === 'backup' ? fmtDate(target.backup.created_at) : fmtDate(target.file.modified_at)
  const title = target.kind === 'backup' ? `Restore the backup from ${when}?` : `Restore from ${target.file.name}?`
  return (
    <Dialog title={title} onClose={close} className="restore-dialog">
      <p>
        {target.kind === 'backup'
          ? `Your study data will be replaced by this ${kindLabel(target.backup.kind).toLowerCase()} backup from ${when}.`
          : `Your study data will be replaced by the data in ${target.file.name} (last changed ${when}).`}{' '}
        Changes you made since then will be replaced.
      </p>
      <p>A safety backup of your current data is taken first, so you can go back to it. The app restarts when the restore is done.</p>
      <ErrorNotice error={restore.error} />
      <p className="settings-status" role="status">
        {restore.busy ? 'Restoring…' : restarting ? 'Restored. Restarting…' : ''}
      </p>
      <div className="dialog-actions">
        <button className="btn" aria-disabled={locked || undefined} onClick={close}>
          Cancel
        </button>
        <button className="btn danger" aria-disabled={locked || undefined} onClick={run}>
          {restore.busy ? 'Restoring…' : 'Restore and restart'}
        </button>
      </div>
    </Dialog>
  )
}
