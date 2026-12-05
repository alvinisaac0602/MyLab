import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { AppContext } from '../src/main/context'
import { resolveStorageLayout } from '../src/main/reliability/storageLayout'
import {
  createSyntheticLogoPngDataUrl,
  createSyntheticStampPngDataUrl,
  ensureDemoEnvironmentSeeded,
  resetDemoEnvironment
} from '../src/main/services/demoEnvironment'
import { getActiveLaboratoryProfile } from '../src/main/services/laboratoryProfiles'
import { listClients } from '../src/main/services/clients'
import { listProjects } from '../src/main/services/projects'
import { listReports, resolveReportFile } from '../src/main/services/reports'
import { listSamples } from '../src/main/services/samples'
import { login } from '../src/main/services/auth'

function extractPdfText(buf: Buffer): string {
  const raw = buf.toString('latin1')
  const out: string[] = [raw]
  let pos = 0
  while ((pos = raw.indexOf('stream', pos)) !== -1) {
    const nl = raw.indexOf('\n', pos)
    const end = raw.indexOf('endstream', nl)
    if (nl < 0 || end < 0) break
    const s = buf.subarray(nl + 1, end)
    for (const cand of [s, s.subarray(0, Math.max(0, s.length - 1))]) {
      try {
        const inflated = inflateSync(cand).toString('latin1')
        out.push(inflated)
        const decodedLines = inflated
          .split('\n')
          .map((line) =>
            [...line.matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join('')
          )
          .filter(Boolean)
        out.push(decodedLines.join('\n'))
        break
      } catch {
        /* skip */
      }
    }
    pos = end + 9
  }
  return out.join('\n')
}

describe('MyLab Isolated Demonstration Environment', () => {
  it('isolates demo storage directories completely from production Heartland data', () => {
    const prod = resolveStorageLayout({
      isPackaged: true,
      appDataDir: 'C:\\Users\\Tester\\AppData\\Roaming',
      localAppDataDir: 'C:\\Users\\Tester\\AppData\\Local'
    })
    const demo = resolveStorageLayout({
      isPackaged: true,
      appDataDir: 'C:\\Users\\Tester\\AppData\\Roaming',
      localAppDataDir: 'C:\\Users\\Tester\\AppData\\Local',
      demoMode: true
    })

    expect(prod.dbPath).toMatch(/heartland-desktop[\\/]db[\\/]heartland\.sqlite$/i)
    expect(demo.mode).toBe('demo')
    expect(demo.userDataDir).toMatch(/mylab-demo$/i)
    expect(demo.dbPath).toMatch(/mylab-demo[\\/]db[\\/]mylab-demo\.sqlite$/i)
    expect(demo.userDataDir).not.toBe(prod.userDataDir)
    expect(demo.sessionDataDir).not.toBe(prod.sessionDataDir)
  })

  it('seeds clean synthetic demo laboratory, project, tests, and branded PDFs with zero Heartland confidential leakage', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mylab-demo-test-'))
    const demoCtx = new AppContext(dir, { isDemoMode: true, storageMode: 'demo' })
    try {
      expect(createSyntheticLogoPngDataUrl().startsWith('data:image/png;base64,')).toBe(true)
      expect(createSyntheticStampPngDataUrl().startsWith('data:image/png;base64,')).toBe(true)

      await ensureDemoEnvironmentSeeded(demoCtx)

      const profile = getActiveLaboratoryProfile(demoCtx.db)
      expect(profile.name).toBe('Apex Geotechnical & Materials Lab')
      expect(profile.useLegacyCrest).toBe(false)
      expect(profile.logoDataUrl).toContain('data:image/png;base64,')

      const { user } = await login(demoCtx.db, { username: 'demo', password: 'DemoLab2026!' })
      const clients = listClients(demoCtx.db)
      expect(clients).toHaveLength(1)
      expect(clients[0].name).toBe('Meridian Infrastructure Partners')

      const projects = listProjects(demoCtx.db, user)
      expect(projects).toHaveLength(1)
      expect(projects[0].name).toBe('Central Bypass Highway Investigation')

      const samples = listSamples(demoCtx.db, user, { projectId: projects[0].id })
      expect(samples.length).toBeGreaterThanOrEqual(3)

      const reports = listReports(demoCtx.db, user, { projectId: projects[0].id })
      expect(reports.length).toBeGreaterThanOrEqual(2)
      for (const r of reports) {
        const file = resolveReportFile(demoCtx, user, r.revisions[0].id)
        const text = extractPdfText(readFileSync(file.path))
        expect(text).toContain('Apex Geotechnical & Materials Lab')
        expect(text).toContain('MyLab')
        expect(text).not.toMatch(/Heartland|Namugongo|Kampala|UNBS\/LRS\/0046|Uganda/i)
      }

      // Reset works cleanly in demo mode
      await resetDemoEnvironment(demoCtx)
      const resetProfile = getActiveLaboratoryProfile(demoCtx.db)
      expect(resetProfile.name).toBe('Apex Geotechnical & Materials Lab')
    } finally {
      demoCtx.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)

  it('refuses demo reset when called on a non-demo workstation context', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'heartland-prod-guard-'))
    const prodCtx = new AppContext(dir, { isDemoMode: false, storageMode: 'packaged' })
    try {
      await expect(resetDemoEnvironment(prodCtx)).rejects.toThrow(/only allowed inside the isolated MyLab Demo Environment/)
    } finally {
      prodCtx.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
