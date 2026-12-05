import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron'
import { join } from 'node:path'
import { AppContext } from './context'
import { registerIpc } from './ipc'
import { runAutoBackupIfDue } from './services/backup'
import { UpdateManager } from './services/updater'

let ctx: AppContext | undefined
let updater: UpdateManager | undefined

// Allow a separate data directory (used for testing / portable installs).
const override = process.env['HEARTLAND_DATA_DIR']
let gotLock = true
if (override) {
  app.setPath('userData', override)
} else {
  gotLock = app.requestSingleInstanceLock()
  if (!gotLock) {
    app.quit()
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 700,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Heartland Desktop',
    backgroundColor: '#0b1b33',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })
  const showFallback = setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) win.show()
  }, 5000)
  win.once('ready-to-show', () => {
    clearTimeout(showFallback)
    win.show()
  })
  win.once('closed', () => clearTimeout(showFallback))

  // Never let the renderer navigate away, attach webviews, or open arbitrary windows.
  win.webContents.on('did-fail-load', (_e, code, desc, url) =>
    console.error('[window] did-fail-load', code, desc, url)
  )
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    const dev = process.env['ELECTRON_RENDERER_URL']
    if (!(dev && url.startsWith(dev)) && !url.startsWith('file://')) e.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

if (gotLock) {
  app.on('second-instance', () => {
    const existing = BrowserWindow.getAllWindows()[0]
    if (existing) {
      if (existing.isMinimized()) existing.restore()
      existing.focus()
    } else if (ctx) {
      createWindow()
    }
  })

  app
    .whenReady()
    .then(() => {
      Menu.setApplicationMenu(null)
      session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
      ctx = new AppContext(app.getPath('userData'))
      updater = new UpdateManager(ctx)
      registerIpc(ctx, updater)
      createWindow()
      updater.start()

      const tick = () => runAutoBackupIfDue(ctx!).catch((e) => console.error('[backup] automatic backup failed', e))
      void tick()
      setInterval(tick, 3_600_000)

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
      })
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      console.error('[startup] Failed to start Heartland Desktop:', err)
      try {
        dialog.showErrorBox('Heartland Desktop failed to start', message)
      } catch {
        /* headless fallback */
      }
      try {
        updater?.dispose()
        ctx?.close()
      } catch {
        /* already closed */
      }
      app.exit(1)
    })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    try {
      updater?.dispose()
      ctx?.close()
    } catch {
      /* already closed */
    }
  })
}
