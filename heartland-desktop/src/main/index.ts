import { app, BrowserWindow, Menu, session, shell } from 'electron'
import { join } from 'node:path'
import { AppContext } from './context'
import { registerIpc } from './ipc'
import { ReliabilityLogger } from './reliability/logger'
import { showRecoveryWindow } from './reliability/recoveryWindow'
import {
  markActiveSessionStarted,
  markCleanShutdown,
  runStartupHealthChecks,
  type StartupHealthReport
} from './reliability/startupHealth'
import { applyElectronStoragePaths, resolveStorageLayout } from './reliability/storageLayout'
import { runAutoBackupIfDue } from './services/backup'
import { ensureDemoEnvironmentSeeded } from './services/demoEnvironment'
import { UpdateManager } from './services/updater'

const isDemoMode = process.argv.includes('--demo') || process.env['MYLAB_DEMO_MODE'] === '1'

const layout = resolveStorageLayout({
  isPackaged: app.isPackaged,
  appDataDir: app.getPath('appData'),
  localAppDataDir: process.env['LOCALAPPDATA'] || app.getPath('appData'),
  overrideUserDataDir: process.env['HEARTLAND_DATA_DIR'],
  demoMode: isDemoMode
})

// Must run before app.whenReady(): separates session cache from durable database & config,
// and isolates dev/demo sessions from installed production data unless HEARTLAND_DATA_DIR is set.
applyElectronStoragePaths(app, layout)

const logger = new ReliabilityLogger(layout.logsDir)

let ctx: AppContext | undefined
let updater: UpdateManager | undefined
let backupInterval: ReturnType<typeof setInterval> | undefined
let latestStartupReport: StartupHealthReport | null = null
let startupCompletedCleanly = false

const gotLock = isDemoMode || process.env['HEARTLAND_DATA_DIR'] ? true : app.requestSingleInstanceLock()
if (!gotLock) {
  logger.info('startup', 'single_instance_handoff', 'Second instance detected; focusing existing MyLab window and exiting.')
  app.quit()
}

function getPreloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

function getRendererEntryPath(): string {
  return join(__dirname, '../renderer/index.html')
}

function createWindow(): void {
  const isMac = process.platform === 'darwin'
  const win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: isDemoMode ? 'MyLab – Demo Environment' : 'MyLab – Laboratory Management System',
    backgroundColor: '#f8fafc',
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' as const }
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: '#0b1b33',
            symbolColor: '#e2e8f0',
            height: 36
          }
        }),
    webPreferences: {
      preload: getPreloadPath(),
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

  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    // Ignore benign dev aborted reloads; log & recover on real load failures
    if (code === -3) return
    logger.error('renderer', 'did_fail_load', `Renderer failed to load (${code}: ${desc})`, { code, desc, url })
    if (!win.isDestroyed()) win.close()
    const report: StartupHealthReport = {
      checkedAt: new Date().toISOString(),
      ok: false,
      highestSeverity: 'CRITICAL',
      dataSafe: true,
      uncleanPreviousShutdown: false,
      storageMode: layout.mode,
      userDataDir: layout.userDataDir,
      sessionDataDir: layout.sessionDataDir,
      logsDir: layout.logsDir,
      dbPath: layout.dbPath,
      checks: [
        ...(latestStartupReport?.checks ?? []),
        {
          id: 'renderer-load',
          label: 'Application Interface Load',
          severity: 'CRITICAL',
          ok: false,
          detail: `Failed to load user interface (${desc}, code ${code}).`
        }
      ],
      actionsAttempted: ['Logged renderer load failure diagnostics'],
      userSummary: `The MyLab user interface failed to load cleanly (${desc}).`,
      recommendedAction: 'Click Retry Startup. If this repeats, Export Diagnostic Logs and reinstall MyLab.'
    }
    showRecoveryWindow({
      report,
      logger,
      preloadPath: getPreloadPath(),
      onRetry: async () => startApplication(),
      onClose: () => app.exit(1)
    })
  })

  win.webContents.on('render-process-gone', (_e, details) => {
    logger.error('renderer', 'render_process_gone', `Renderer process exited unexpectedly: ${details.reason}`, {
      reason: details.reason,
      exitCode: details.exitCode
    })
  })

  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
  win.webContents.on('context-menu', (_e, params) => {
    const template: Electron.MenuItemConstructorOptions[] = []
    if (params.isEditable) {
      template.push(
        { label: 'Undo', role: 'undo', enabled: params.editFlags.canUndo },
        { label: 'Redo', role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { label: 'Cut', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'Copy', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'Paste', role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: 'Select All', role: 'selectAll', enabled: params.editFlags.canSelectAll }
      )
    } else if (params.selectionText.trim().length > 0) {
      template.push({ label: 'Copy', role: 'copy' })
    }
    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup({ window: win })
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    const dev = process.env['ELECTRON_RENDERER_URL']
    if (!(dev && url.startsWith(dev)) && !url.startsWith('file://')) e.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void win.loadFile(getRendererEntryPath())
}

async function startApplication(): Promise<void> {
  const requiredResources = [getPreloadPath(), ...(process.env['ELECTRON_RENDERER_URL'] ? [] : [getRendererEntryPath()])]
  const health = runStartupHealthChecks({
    layout,
    logger,
    hasSingleInstanceLock: gotLock,
    requiredResources
  })
  latestStartupReport = health

  if (!health.ok) {
    showRecoveryWindow({
      report: health,
      logger,
      preloadPath: getPreloadPath(),
      onRetry: async () => startApplication(),
      onClose: () => app.exit(1)
    })
    return
  }

  try {
    markActiveSessionStarted(layout)
    ctx?.close()
    ctx = new AppContext(layout.userDataDir, {
      isDemoMode,
      storageMode: layout.mode,
      dbFileName: isDemoMode ? 'mylab-demo.sqlite' : 'heartland.sqlite'
    })
    if (isDemoMode) {
      await ensureDemoEnvironmentSeeded(ctx)
    }
    updater?.dispose()
    updater = new UpdateManager(ctx, { logger })
    registerIpc(ctx, updater, { logger, getStartupReport: () => latestStartupReport })
    startupCompletedCleanly = true
    createWindow()
    if (!isDemoMode) {
      updater.start()
    }

    if (backupInterval) clearInterval(backupInterval)
    const tick = () => runAutoBackupIfDue(ctx!).catch((e) => logger.error('database', 'auto_backup_failed', (e as Error).message))
    void tick()
    backupInterval = setInterval(tick, 3_600_000)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    logger.error('startup', 'app_context_init_failed', msg, { err })
    const failureReport: StartupHealthReport = {
      ...health,
      ok: false,
      highestSeverity: 'CRITICAL',
      userSummary: `MyLab could not initialize the laboratory database: ${msg}`,
      recommendedAction:
        'Review the diagnostics below or Export Diagnostic Logs before making changes. Your existing database backups remain preserved.'
    }
    showRecoveryWindow({
      report: failureReport,
      logger,
      preloadPath: getPreloadPath(),
      onRetry: async () => startApplication(),
      onClose: () => app.exit(1)
    })
  }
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
    .then(async () => {
      Menu.setApplicationMenu(null)
      session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
      await startApplication()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0 && startupCompletedCleanly) createWindow()
      })
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error('startup', 'when_ready_failed', msg, { err })
      try {
        updater?.dispose()
        ctx?.close()
      } catch {
        /* ignore cleanup failure */
      }
      app.exit(1)
    })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    logger.info('shutdown', 'app_shutting_down', 'Closing MyLab cleanly')
    try {
      if (backupInterval) clearInterval(backupInterval)
      updater?.dispose()
      ctx?.close()
      if (startupCompletedCleanly) markCleanShutdown(layout)
      logger.info('shutdown', 'app_shutdown_complete', 'Database checkpointed and closed cleanly')
    } catch (err) {
      logger.error('shutdown', 'shutdown_error', err instanceof Error ? err.message : String(err))
    }
  })
}
