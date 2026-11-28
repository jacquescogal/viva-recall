import { join } from 'node:path'
import { app, BrowserWindow, dialog, nativeTheme, protocol, safeStorage, session, shell } from 'electron'
import { MEDIA_SCHEME } from '@shared/media'
import { EVENTS } from '@shared/ipc'
import type { Cipher } from './config'
import { AppContext } from './context'
import { startE2e, type E2eRun } from './e2e/run'
import { readE2eSwitch } from './e2e/switch'
import { DESKTOP_HOST, registerIpc } from './ipc'
import { mediaResponse } from './services/media'
import { openWithSafetyRetry, safetyBackupDialog } from './startup'
import { storedWindowTheme, windowBackground } from './windowTheme'

let win: BrowserWindow | undefined
let ctx: AppContext | undefined

// `npm run e2e` only: null unless VIVA_RECALL_E2E=1 in an unpackaged build. Must run before `ready`,
// because it moves the user-data directory.
const e2eSwitch = readE2eSwitch(process.env, app.isPackaged)
const e2e: E2eRun | undefined = e2eSwitch ? startE2e(app, e2eSwitch) : undefined

// Card images (card-media spec). Must run before `ready`. standard: host/path parsing with dot segments resolved;
// secure: not mixed content in the app page. No bypassCSP (the page CSP lists it in img-src only), no
// supportFetchAPI or corsEnabled (page script can't fetch the bytes), no stream or service workers.
protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true } }])

const cipher: Cipher = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encrypt: (plain) => safeStorage.encryptString(plain),
  decrypt: (buf) => safeStorage.decryptString(buf)
}

function fixturesFile(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'fixtures', 'fixtures.json')
    : join(app.getAppPath(), 'resources', 'fixtures', 'fixtures.json')
}

function solarSystemTemplateFile(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'templates', 'solar-system.json')
    : join(app.getAppPath(), 'resources', 'templates', 'solar-system.json')
}

/** The window background for the theme the renderer last mirrored (System until it has), so Dark never flashes white. */
function themedBackground(): string {
  return windowBackground(ctx ? storedWindowTheme(ctx.repo) : 'system', nativeTheme.shouldUseDarkColors)
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 860,
    minHeight: 600,
    title: 'Viva Recall',
    backgroundColor: themedBackground(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    // In e2e runs nothing leaves the machine: the link is only recorded for the runner to check.
    if (e2e) e2e.blockExternal(url)
    else if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))

  // Development aid: VIVA_RECALL_CAPTURE=<file.png> saves a screenshot after load, then quits.
  const capture = process.env.VIVA_RECALL_CAPTURE
  if (capture && !app.isPackaged) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const img = await win!.webContents.capturePage()
        const { writeFileSync } = await import('node:fs')
        writeFileSync(capture, img.toPNG())
        app.quit()
      }, 1500)
    })
  }
}

app.whenReady().then(() => {
  e2e?.guardRenderer(session.defaultSession)
  const backupsDir = join(app.getPath('userData'), 'backups')
  // A destructive upgrade needs a checked safety backup first; without one nothing is changed and the learner chooses
  // Retry or Quit in a native message box (keyboard: Tab or arrows between the buttons, Enter, Esc for Quit).
  const options: ConstructorParameters<typeof AppContext>[0] = {
    dbFile: join(app.getPath('userData'), 'study.db'),
    backupsDir,
    mediaDir: join(app.getPath('userData'), 'media'),
    fixturesFile: fixturesFile(),
    solarSystemTemplateFile: solarSystemTemplateFile(),
    cipher,
    onCardChanged: (id) => win?.webContents.send(EVENTS.cardsChanged, id),
    stubs: e2e?.stubs,
    // After a restore: start again on the restored file. exit() skips before-quit, so no quit backup runs on the closed db.
    // In e2e runs the request is only recorded: the runner's app never restarts.
    relaunch: e2e
      ? () => e2e.relaunch()
      : () => {
          app.relaunch()
          app.exit(0)
        }
  }
  const opened = openWithSafetyRetry(
    () => new AppContext(options),
    (e) => (dialog.showMessageBoxSync(safetyBackupDialog(e, backupsDir)) === 0 ? 'retry' : 'quit')
  )
  if (!opened) {
    app.quit()
    return
  }
  ctx = opened
  e2e?.seed(ctx)
  // Only vr-media://m/<hash> with a row and a file is served; anything else is 404 (mediaResponse).
  const media = ctx.media
  session.defaultSession.protocol.handle(MEDIA_SCHEME, (request) => mediaResponse(media, request.url, request.method))
  // In e2e runs no folder or native file dialog opens: the backups folder is recorded, a backup file pick is cancelled,
  // an image pick answers with the fixture image and a From file… pick with a small Markdown file.
  registerIpc(
    ctx,
    () => win?.webContents,
    e2e
      ? {
          openPath: async (p) => (e2e.blockOpenPath(p), ''),
          pickDatabaseFile: () => e2e.pickDatabaseFile(),
          pickImageFile: () => e2e.pickImageFile(),
          pickPackageFile: () => e2e.pickPackageFile(),
          pickSourceFile: () => e2e.pickSourceFile()
        }
      : DESKTOP_HOST
  )
  ctx.start()
  createWindow()
  // Under System the background follows an OS scheme change; for Light/Dark this re-applies the same colour.
  nativeTheme.on('updated', () => {
    if (win && !win.isDestroyed()) win.setBackgroundColor(themedBackground())
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// One quit backup, then quit for real. backupOnQuit never rejects and gives up after 10 s.
let quitBackupTaken = false
app.on('before-quit', (event) => {
  if (quitBackupTaken || !ctx) return
  quitBackupTaken = true
  event.preventDefault()
  const backups = ctx.backups
  void backups.backupOnQuit(10_000).finally(() => {
    app.quit()
    // Still running a while later means the quit was cancelled: the next quit takes a fresh backup, and the hourly
    // daily-backup check (stopped by backupOnQuit) resumes. Wait for any backup still writing (a quit backup that
    // outlived its timeout) so startDaily's stale-temp cleanup can't delete its in-progress file.
    setTimeout(() => {
      quitBackupTaken = false
      void backups.whenIdle().then(() => backups.startDaily())
    }, 5_000).unref()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
