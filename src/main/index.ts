import { join } from 'node:path'
import { app, BrowserWindow, nativeTheme, safeStorage, shell } from 'electron'
import { EVENTS } from '@shared/ipc'
import type { Cipher } from './config'
import { AppContext } from './context'
import { registerIpc } from './ipc'
import { parseWindowTheme, WINDOW_THEME_SETTING, windowBackground } from './windowTheme'

let win: BrowserWindow | undefined
let ctx: AppContext | undefined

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
  return windowBackground(parseWindowTheme(ctx?.repo.getSetting(WINDOW_THEME_SETTING)), nativeTheme.shouldUseDarkColors)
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
    if (/^https?:/.test(url)) shell.openExternal(url)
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
  ctx = new AppContext({
    dbFile: join(app.getPath('userData'), 'study.db'),
    fixturesFile: fixturesFile(),
    solarSystemTemplateFile: solarSystemTemplateFile(),
    cipher,
    onCardChanged: (id) => win?.webContents.send(EVENTS.cardsChanged, id)
  })
  registerIpc(ctx, () => win?.webContents)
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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
