import { BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import type { ReliabilityLogger } from './logger'
import type { StartupHealthReport } from './startupHealth'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Self-contained offline recovery window shown whenever Heartland encounters a
 * user-intervention or critical startup error, or an unrecoverable renderer crash.
 * Does not depend on Vite or the main React bundle.
 */
export function showRecoveryWindow(opts: {
  report: StartupHealthReport
  logger: ReliabilityLogger
  preloadPath: string
  onRetry: () => Promise<void>
  onClose: () => void
}): BrowserWindow {
  const { report, logger } = opts

  const win = new BrowserWindow({
    width: 720,
    height: 600,
    minWidth: 600,
    minHeight: 480,
    resizable: true,
    title: 'Heartland Desktop — Startup Recovery',
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: opts.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  const handler = async (
    _evt: Electron.IpcMainInvokeEvent,
    payload: { action?: 'retry' | 'exportLogs' | 'close' }
  ): Promise<{ ok: boolean; data?: unknown; error?: { code: string; message: string } }> => {
    const action = payload?.action
    if (action === 'retry') {
      logger.info('recovery', 'user_retry_startup', 'User triggered Retry Startup from recovery window')
      if (!win.isDestroyed()) win.close()
      await opts.onRetry()
      return { ok: true, data: true }
    }
    if (action === 'exportLogs') {
      const stamp = new Date().toISOString().slice(0, 10)
      const save = await dialog.showSaveDialog(win, {
        title: 'Export Heartland Diagnostic Logs',
        defaultPath: join(report.logsDir, `heartland-diagnostics-${stamp}.json`),
        filters: [{ name: 'Diagnostic Report (*.json)', extensions: ['json'] }]
      })
      if (save.canceled || !save.filePath) return { ok: true, data: { saved: false } }
      const out = logger.exportDiagnosticReport(save.filePath, { startupReport: report })
      return { ok: true, data: { saved: true, ...out } }
    }
    if (action === 'close') {
      if (!win.isDestroyed()) win.close()
      opts.onClose()
      return { ok: true, data: true }
    }
    return { ok: false, error: { code: 'VALIDATION', message: 'Unknown recovery action' } }
  }

  ipcMain.removeHandler('recovery:action')
  ipcMain.handle('recovery:action', handler)
  win.once('closed', () => {
    ipcMain.removeHandler('recovery:action')
  })

  const checksHtml = report.checks
    .map(
      (c) => `
      <li class="check ${c.ok ? 'ok' : 'bad'}">
        <span class="dot">${c.ok ? '✓' : '!'}</span>
        <div>
          <div class="check-title">${escapeHtml(c.label)}</div>
          <div class="check-detail">${escapeHtml(c.detail)}</div>
        </div>
      </li>`
    )
    .join('')

  const attemptedHtml =
    report.actionsAttempted.length > 0
      ? `<ul>${report.actionsAttempted.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`
      : '<p class="muted">No destructive changes were performed.</p>'

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" />
<title>Heartland Desktop — Startup Recovery</title>
<style>
  body { font-family: 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif; margin: 0; background: #f8fafc; color: #0f172a; padding: 28px; line-height: 1.5; }
  .card { max-width: 660px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 24px; box-shadow: 0 4px 16px rgba(15,23,42,.06); }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
  .safe { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
  .warn { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
  h1 { margin: 8px 0 6px; font-size: 20px; }
  h2 { margin: 16px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: #475569; }
  p, li { font-size: 13.5px; color: #334155; }
  .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; }
  .checks { list-style: none; padding: 0; margin: 0; }
  .check { display: flex; gap: 10px; padding: 7px 0; border-bottom: 1px solid #f1f5f9; }
  .check:last-child { border-bottom: none; }
  .dot { width: 20px; height: 20px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: 11px; flex-shrink: 0; margin-top: 2px; }
  .ok .dot { background: #dcfce7; color: #166534; }
  .bad .dot { background: #fee2e2; color: #991b1b; }
  .check-title { font-weight: 600; font-size: 13px; color: #0f172a; }
  .check-detail { font-size: 12px; color: #475569; }
  .muted { color: #64748b; margin: 0; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; padding-top: 16px; border-top: 1px solid #e2e8f0; }
  button { font-family: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; cursor: pointer; border: 1px solid #cbd5e1; background: #fff; color: #1e293b; }
  button.primary { background: #245cb8; border-color: #245cb8; color: #fff; }
  button:hover { opacity: .92; }
  #msg { margin-top: 10px; font-size: 12px; color: #0f766e; }
</style>
</head>
<body>
  <div class="card">
    <span class="badge ${report.dataSafe ? 'safe' : 'warn'}">
      ${report.dataSafe ? 'Your laboratory database and projects are SAFE' : 'Database check needs attention — backups preserved'}
    </span>
    <h1>Heartland Desktop needed help starting</h1>
    <p>${escapeHtml(report.userSummary)}</p>

    <h2>Recommended Next Step</h2>
    <div class="box"><p style="margin:0;font-weight:600;">${escapeHtml(report.recommendedAction)}</p></div>

    <h2>What Heartland Attempted</h2>
    <div class="box">${attemptedHtml}</div>

    <h2>Startup Diagnostics</h2>
    <div class="box"><ul class="checks">${checksHtml}</ul></div>

    <div class="actions">
      <button class="primary" onclick="act('retry')">Retry Startup</button>
      <button onclick="act('exportLogs')">Export Diagnostic Logs</button>
      <button onclick="act('close')">Close</button>
    </div>
    <div id="msg"></div>
  </div>
<script>
  async function act(action) {
    const msg = document.getElementById('msg');
    msg.textContent = 'Working...';
    try {
      const res = await window.heartland.invoke('recovery:action', { action });
      if (action === 'exportLogs' && res?.data?.saved) {
        msg.textContent = 'Saved diagnostic report to: ' + res.data.path;
      } else if (!res?.ok) {
        msg.textContent = res?.error?.message || 'Action failed.';
      } else {
        msg.textContent = '';
      }
    } catch (e) {
      msg.textContent = e && e.message ? e.message : String(e);
    }
  }
</script>
</body>
</html>`

  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  return win
}
