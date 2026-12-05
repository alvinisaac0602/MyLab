import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import { createSample } from '../src/main/services/samples'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements, submitFieldTest } from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import { generateReport, issueReportRevision, resolveReportFile } from '../src/main/services/reports'
import { createBackup, exportBackupFile, importAndRestoreBackup, listBackups } from '../src/main/services/backup'
import { runSystemDiagnostics } from '../src/main/services/diagnostics'
import { getDashboard } from '../src/main/services/dashboard'
import { listAudit } from '../src/main/services/audit'

let t: ReturnType<typeof makeCtx>
beforeEach(() => {
  t = makeCtx()
})
afterEach(() => t.cleanup())

describe('Phase 8 backup export/import, diagnostics, and dashboard pipeline', () => {
  it('exports a verified backup and restores from an external backup file safely', async () => {
    const dir = await seedDirector(t.ctx)
    const c1 = createClient(t.ctx.db, dir, { name: 'Initial Client' })
    const b1 = await createBackup(t.ctx, 'MANUAL', dir, 'Before client 2')

    const exportPath = join(t.ctx.dataDir, 'external-copy.sqlite')
    const exported = exportBackupFile(t.ctx, dir, b1.id, exportPath)
    expect(existsSync(exported.path)).toBe(true)
    expect(createHash('sha256').update(readFileSync(exported.path)).digest('hex')).toBe(exported.sha256)
    expect(listAudit(t.ctx.db, { limit: 5, offset: 0 }).some((a) => a.action === 'BACKUP_EXPORTED')).toBe(true)

    // Add extra client after snapshot, verify invalid restore rejection leaves DB untouched
    createClient(t.ctx.db, dir, { name: 'After Snapshot Client' })
    expect(c1.id).toBeGreaterThan(0)
    const bogusFile = join(t.ctx.dataDir, 'not-a-db.sqlite')
    writeFileSync(bogusFile, 'not-sqlite')
    await expect(importAndRestoreBackup(t.ctx, dir, bogusFile)).rejects.toThrow(/valid MyLab database backup/)

    // Restore from valid external copy
    await importAndRestoreBackup(t.ctx, dir, exportPath)
    const clients = t.ctx.db.prepare('SELECT name FROM clients').all() as { name: string }[]
    expect(clients.map((c) => c.name)).toEqual(['Initial Client'])

    const allBackups = listBackups(t.ctx.db)
    expect(allBackups.some((b) => b.kind === 'PRE_RESTORE')).toBe(true)
    expect(allBackups.some((b) => b.note === 'Imported from external file')).toBe(true)
    expect(listAudit(t.ctx.db, { limit: 5, offset: 0 }).some((a) => a.action === 'BACKUP_RESTORED')).toBe(true)
  })

  it('computes dashboard testing pipeline metrics and detects tampered files in system diagnostics', async () => {
    const dir = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
    const tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'Highways Agency' }).id
    const projectId = createProject(t.ctx.db, dir, {
      name: 'Bypass Phase 1',
      clientId,
      location: 'Ring Road',
      projectType: 'Road and Pavement',
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id
    const locationId = createLocation(t.ctx.db, tech, { projectId, name: 'Ch 1+200' }).id
    const boreholeId = createBorehole(t.ctx.db, tech, { projectId, locationId, reference: 'BH-01', depthM: 12 }).id
    const sampleId = createSample(t.ctx.db, tech, { projectId, locationId, boreholeId, sampleType: 'DISTURBED' }).id

    const mcStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    const lt = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'MOISTURE_CONTENT', standardEditionId: mcStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: lt.id,
      rawInput: { trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 120, drySoilPlusContainerG: 105 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: lt.id })
    submitLabTest(t.ctx.db, tech, { id: lt.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: lt.id, comments: 'Verified' })

    const sptStd = listFieldStandards(t.ctx.db, { testTypeCode: 'SPT' })[0].id
    const ft = createFieldTest(t.ctx.db, tech, { projectId, locationId, boreholeId, testTypeCode: 'SPT', standardEditionId: sptStd })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: ft.id,
      rawInput: {
        depthFromM: 3.0,
        seatingBlows: 4,
        seatingPenetrationMm: 150,
        increment1Blows: 8,
        increment1PenetrationMm: 150,
        increment2Blows: 10,
        increment2PenetrationMm: 150,
        groundwaterDepthM: null,
        soilDescription: 'Dense silty sand',
        hammerType: 'Automatic trip hammer',
        energyRatioPct: null,
        cbFactor: null,
        csFactor: null,
        crFactor: null
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: ft.id })
    submitFieldTest(t.ctx.db, tech, { id: ft.id })

    const rep = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: lt.id })
    await issueReportRevision(t.ctx, dir, { revisionId: rep.revisions[0].id })

    const dash = getDashboard(t.ctx, dir)
    expect(dash.testing).toEqual({
      labTotal: 1,
      labPendingQa: 0,
      labApproved: 1,
      fieldTotal: 1,
      fieldPendingQa: 1,
      fieldApproved: 0,
      reportsTotal: 1,
      reportsIssued: 1
    })

    const cleanDiag = runSystemDiagnostics(t.ctx, '0.1.0')
    expect(cleanDiag.databaseIntegrity.ok).toBe(true)
    expect(cleanDiag.foreignKeys.ok).toBe(true)
    expect(cleanDiag.auditChain.valid).toBe(true)
    expect(cleanDiag.reports).toEqual({ totalRevisions: 1, verified: 1, missing: 0, corrupted: 0 })
    expect(cleanDiag.storageBytes.total).toBeGreaterThan(0)

    // Corrupt PDF on disk and verify diagnostics catches it
    const pdf = resolveReportFile(t.ctx, dir, rep.revisions[0].id)
    writeFileSync(pdf.path, 'corrupted')
    const brokenDiag = runSystemDiagnostics(t.ctx, '0.1.0')
    expect(brokenDiag.reports).toEqual({ totalRevisions: 1, verified: 0, missing: 0, corrupted: 1 })
  })
})
