import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BackupInfo, BackupOverview } from '@shared/types'
import { fmtDate } from './ui'
import { ipcError, stubApi } from '../testing/api'
import { BackupsPanel, formatBytes, kindLabel, missingImagesText } from './BackupsPanel'

const daily: BackupInfo = { name: 'study-20261126-090000-daily.db', kind: 'daily', created_at: '2026-11-26T09:00:00.000Z', bytes: 81920 }
const pre: BackupInfo = { name: 'study-20261125-080000-pre-migration.db', kind: 'pre-migration', created_at: '2026-11-25T08:00:00.000Z', bytes: 3 * 1024 * 1024 }
const manual: BackupInfo = { name: 'study-20261127-100000-manual.db', kind: 'manual', created_at: '2026-11-27T10:00:00.000Z', bytes: 90000 }

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

/** A main process holding `backups`; Back up now prepends `manual`. */
function stubBackups(overview: Partial<BackupOverview> = {}, extra: Parameters<typeof stubApi>[0] = {}) {
  const state: BackupOverview = { backups: [daily, pre], lastFailure: null, ...overview }
  return stubApi({
    'backup:list': () => ({ ...state, backups: [...state.backups] }),
    'backup:create': () => {
      state.backups.unshift(manual)
      return manual
    },
    ...extra
  })
}

const mount = (onKeepDaysChange = vi.fn()) => {
  render(<BackupsPanel keepDays={7} onKeepDaysChange={onKeepDaysChange} />)
  return onKeepDaysChange
}
const rows = () => screen.getAllByRole('row').slice(1)

describe('BackupsPanel', () => {
  it('lists backups newest first with date, kind and size', async () => {
    stubBackups()
    mount()
    await screen.findAllByRole('button', { name: 'Restore…' })
    expect(rows().map((r) => within(r).getAllByRole('cell').slice(0, 3).map((c) => c.textContent))).toEqual([
      [fmtDate(daily.created_at), 'Daily', '80 KB'],
      [fmtDate(pre.created_at), 'Before update', '3.0 MB']
    ])
  })

  it('Back up now adds a manual row, announces it and keeps focus', async () => {
    const api = stubBackups()
    const user = userEvent.setup()
    mount()
    await screen.findAllByRole('button', { name: 'Restore…' })
    const button = screen.getByRole('button', { name: 'Back up now' })
    button.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(rows()).toHaveLength(3))
    expect(within(rows()[0]).getByText('Manual')).toBeTruthy()
    expect(api.callsTo('backup:create')).toEqual([[]])
    const announced = screen.getByText(`Backup created: ${fmtDate(manual.created_at)}.`)
    expect(announced.getAttribute('role')).toBe('status')
    // Shown, not only announced.
    expect(announced.classList.contains('settings-status')).toBe(false)
    expect(document.activeElement).toBe(button)
  })

  it('ignores presses while a backup is running', async () => {
    const pending = deferred<BackupInfo>()
    const api = stubBackups({}, { 'backup:create': () => pending.promise })
    const user = userEvent.setup()
    mount()
    const button = screen.getByRole('button', { name: 'Back up now' })
    await user.click(button)
    const busy = screen.getByRole('button', { name: 'Backing up…' })
    expect(busy.getAttribute('aria-disabled')).toBe('true')
    await user.click(busy)
    expect(api.callsTo('backup:create')).toHaveLength(1)
    await act(async () => pending.resolve(manual))
  })

  it('Restore… asks first, naming the date with focus on Cancel; Esc closes back onto that row’s button', async () => {
    const api = stubBackups()
    const user = userEvent.setup()
    mount()
    const second = (await screen.findAllByRole('button', { name: 'Restore…' }))[1]
    second.focus()
    await user.keyboard('{Enter}')
    const dialog = screen.getByRole('dialog', { name: `Restore the backup from ${fmtDate(pre.created_at)}?` })
    expect(dialog.textContent).toMatch(/Changes you made since then will be replaced/)
    expect(dialog.textContent).toMatch(/safety backup of your current data is taken first/)
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(second)
    expect(api.callsTo('backup:restore')).toEqual([])
  })

  it('restores the chosen backup when confirmed', async () => {
    const api = stubBackups({}, { 'backup:restore': () => ({ restarting: true }) })
    const user = userEvent.setup()
    mount()
    await user.click((await screen.findAllByRole('button', { name: 'Restore…' }))[0])
    await user.click(screen.getByRole('button', { name: 'Restore and restart' }))
    expect(api.callsTo('backup:restore')).toEqual([[daily.name]])
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain('Restored. Restarting…')
  })

  it('cannot be cancelled while the restore runs', async () => {
    const pending = deferred<{ restarting: boolean }>()
    stubBackups({}, { 'backup:restore': () => pending.promise })
    const user = userEvent.setup()
    mount()
    await user.click((await screen.findAllByRole('button', { name: 'Restore…' }))[0])
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Restore and restart' }))
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
    expect(cancel.getAttribute('aria-disabled')).toBe('true')
    await user.click(cancel)
    cancel.focus()
    await user.keyboard('{Escape}')
    await user.click(document.querySelector('.dialog-backdrop')!)
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => pending.resolve({ restarting: true }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('keeps the dialog open with the error when the restore is refused', async () => {
    stubBackups({}, { 'backup:restore': () => ipcError('This backup was made by a newer version of Viva Recall and can’t be restored here.') })
    const user = userEvent.setup()
    mount()
    await user.click((await screen.findAllByRole('button', { name: 'Restore…' }))[0])
    await user.click(screen.getByRole('button', { name: 'Restore and restart' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/made by a newer version/)).toBeTruthy()
  })

  it('Restore from file… confirms the picked file before restoring it', async () => {
    const api = stubBackups(
      {},
      {
        'backup:pickFile': () => ({ name: 'old-laptop.db', modified_at: '2026-10-01T12:00:00.000Z', bytes: 1000 }),
        'backup:restoreFile': () => ({ restarting: true })
      }
    )
    const user = userEvent.setup()
    mount()
    const button = screen.getByRole('button', { name: 'Restore from file…' })
    await user.click(button)
    const dialog = screen.getByRole('dialog', { name: 'Restore from old-laptop.db?' })
    expect(api.callsTo('backup:restoreFile')).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'Restore and restart' }))
    expect(api.callsTo('backup:restoreFile')).toEqual([[]])
  })

  it('opens nothing when the file dialog is cancelled', async () => {
    stubBackups({}, { 'backup:pickFile': () => null })
    const user = userEvent.setup()
    mount()
    await user.click(screen.getByRole('button', { name: 'Restore from file…' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the last backup failure as a status', async () => {
    stubBackups({ lastFailure: { at: '2026-11-27T07:00:00.000Z', message: 'Could not take the daily backup: disk full' } })
    mount()
    const failure = await screen.findByText(/disk full/)
    expect(failure.closest('[role="status"]')).toBeTruthy()
    expect(failure.textContent).toContain(fmtDate('2026-11-27T07:00:00.000Z'))
  })

  it('Open backups folder asks main to open it', async () => {
    const api = stubBackups({}, { 'backup:openFolder': () => undefined })
    const user = userEvent.setup()
    mount()
    await user.click(screen.getByRole('button', { name: 'Open backups folder' }))
    expect(api.callsTo('backup:openFolder')).toEqual([[]])
  })

  it('keeps the keep-days value within 1–60', async () => {
    stubBackups()
    const user = userEvent.setup()
    const onChange = mount()
    const field = screen.getByLabelText(/^Keep daily backups for/)
    await user.clear(field)
    await user.type(field, '90')
    expect(onChange).toHaveBeenLastCalledWith(60)
    await user.clear(field)
    await user.type(field, '0')
    expect(onChange).toHaveBeenLastCalledWith(1)
  })
})

describe('BackupsPanel restore notice', () => {
  const notice = { at: '2026-11-27T09:30:00.000Z', missingImages: 3 }

  it('says how many images the last restore could not find; Dismiss from the keyboard hides it and focuses Back up now', async () => {
    const api = stubBackups({ restoreNotice: notice }, { 'backup:dismissRestoreNotice': () => undefined })
    const user = userEvent.setup()
    mount()
    const text = await screen.findByText(/^3 images in this backup could not be found/)
    expect(text.textContent).toContain(fmtDate(notice.at))
    const dismiss = screen.getByRole('button', { name: 'Dismiss' })
    expect(dismiss.getAttribute('aria-describedby')).toBe(text.id)
    // Reached with Tab like any other control.
    screen.getByRole('button', { name: 'Open backups folder' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(dismiss)
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByText(/could not be found/)).toBeNull())
    expect(api.callsTo('backup:dismissRestoreNotice')).toEqual([[]])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Back up now' }))
  })

  it('keeps the notice and shows the error when dismissing fails', async () => {
    stubBackups({ restoreNotice: notice }, { 'backup:dismissRestoreNotice': () => ipcError('disk is read-only') })
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('button', { name: 'Dismiss' }))
    expect(await screen.findByText(/disk is read-only/)).toBeTruthy()
    expect(screen.getByText(/could not be found/)).toBeTruthy()
  })

  it('shows nothing without a notice', async () => {
    stubBackups({ restoreNotice: null })
    mount()
    await screen.findAllByRole('button', { name: 'Restore…' })
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })
})

describe('backup labels', () => {
  it('says how many images are missing, singular for one', () => {
    expect(missingImagesText(1)).toBe('1 image in this backup could not be found')
    expect(missingImagesText(3)).toBe('3 images in this backup could not be found')
  })

  it('names kinds and sizes', () => {
    expect(kindLabel('pre-restore')).toBe('Before restore')
    expect(kindLabel('quit')).toBe('On quit')
    expect(formatBytes(500)).toBe('1 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })
})
