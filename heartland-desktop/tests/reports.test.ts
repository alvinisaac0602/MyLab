import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import { createSample } from '../src/main/services/samples'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements } from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import { generateReport, getReportPreviewBase64, issueReportRevision, listReports, resolveReportFile } from '../src/main/services/reports'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import type { SessionUser } from '../src/shared/types'

let t: ReturnType<typeof makeCtx>
let dir: SessionUser, eng: SessionUser, tech: SessionUser, outsider: SessionUser
let projectId: number, locationId: number, sampleId: number, labId: number, fieldId: number

beforeEach(async () => {
  t = makeCtx()
  dir = await seedDirector(t.ctx)
  eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
  tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
  outsider = await seedUser(t.ctx, dir, 'tech2', 'TECHNICIAN')
  const clientId = createClient(t.ctx.db, dir, { name: 'Bridge Authority' }).id
  projectId = createProject(t.ctx.db, dir, {
    name: 'North Viaduct Investigation',
    clientId,
    location: 'KM 42',
    projectType: 'Geotechnical Investigation',
    consultingEngineerId: eng.id,
    assignments: [
      { userId: eng.id, role: 'ENGINEER' },
      { userId: tech.id, role: 'TECHNICIAN' }
    ]
  }).id
  locationId = createLocation(t.ctx.db, tech, { projectId, name: 'Abutment N' }).id
  const bhId = createBorehole(t.ctx.db, tech, { projectId, locationId, reference: 'BH-01', depthM: 25 }).id
  sampleId = createSample(t.ctx.db, tech, { projectId, locationId, boreholeId: bhId, sampleType: 'BULK' }).id

  const sieveStd = listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
  const lt = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'SIEVE_ANALYSIS', standardEditionId: sieveStd })
  saveLabMeasurements(t.ctx.db, tech, {
    id: lt.id,
    rawInput: {
      totalDryMassG: 1000,
      panMassG: 50,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 19, massRetainedG: 0 },
        { sieveSizeMm: 4.75, massRetainedG: 300 },
        { sieveSizeMm: 2.0, massRetainedG: 250 },
        { sieveSizeMm: 0.425, massRetainedG: 250 },
        { sieveSizeMm: 0.075, massRetainedG: 150 }
      ]
    }
  })
  calculateLabTest(t.ctx.db, tech, { id: lt.id })
  submitLabTest(t.ctx.db, tech, { id: lt.id })
  approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: lt.id, comments: 'Approved' })
  labId = lt.id

  const dcpStd = listFieldStandards(t.ctx.db, { testTypeCode: 'DCP' })[0].id
  const ft = createFieldTest(t.ctx.db, tech, { projectId, locationId, testTypeCode: 'DCP', standardEditionId: dcpStd })
  saveFieldMeasurements(t.ctx.db, tech, {
    id: ft.id,
    rawInput: {
      initialDepthMm: 0,
      soilProfileNotes: 'Silty gravel',
      includeEmpiricalCbrEstimate: true,
      readings: [
        { cumulativeBlows: 0, penetrationMm: 0 },
        { cumulativeBlows: 5, penetrationMm: 60 },
        { cumulativeBlows: 15, penetrationMm: 180 }
      ]
    }
  })
  calculateFieldTest(t.ctx.db, tech, { id: ft.id })
  fieldId = ft.id
})
afterEach(() => t.cleanup())

describe('PDF report generation and revisions', () => {
  it('generates valid individual lab, individual field, and consolidated project PDFs', async () => {
    const labReport = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'INDIVIDUAL_LAB',
      targetId: labId
    })
    expect(labReport.reportReference).toBe('RPT-0001')
    expect(labReport.revisions[0].status).toBe('DRAFT')
    expect(labReport.revisions[0].approvedByName).toContain('eng1')

    const labFile = resolveReportFile(t.ctx, eng, labReport.revisions[0].id)
    expect(existsSync(labFile.path)).toBe(true)
    const labBytes = readFileSync(labFile.path)
    expect(labBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(labBytes.length).toBeGreaterThan(1500)

    const fieldReport = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'INDIVIDUAL_FIELD',
      targetId: fieldId
    })
    const fieldPreview = getReportPreviewBase64(t.ctx, eng, fieldReport.revisions[0].id)
    expect(Buffer.from(fieldPreview.base64, 'base64').subarray(0, 5).toString('ascii')).toBe('%PDF-')

    const consolidated = await generateReport(t.ctx, dir, {
      projectId,
      reportKind: 'CONSOLIDATED_PROJECT'
    })
    const conFile = resolveReportFile(t.ctx, dir, consolidated.revisions[0].id)
    expect(readFileSync(conFile.path).subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })

  it('tracks immutable revisions, supersedes prior issued revisions, and detects disk tampering', async () => {
    const r1 = await generateReport(t.ctx, eng, { projectId, reportKind: 'CONSOLIDATED_PROJECT', notes: 'Initial draft' })
    const rev1Id = r1.revisions[0].id

    expect(() => issueReportRevision(t.ctx, eng, { revisionId: rev1Id })).toThrow(/permission/)
    const issued1 = issueReportRevision(t.ctx, dir, { revisionId: rev1Id, notes: 'Issued for review' })
    expect(issued1.revisions[0].status).toBe('ISSUED')

    // Second revision generated & issued -> rev1 becomes SUPERSEDED, both PDFs stay on disk
    const r2 = await generateReport(t.ctx, eng, { projectId, reportKind: 'CONSOLIDATED_PROJECT', notes: 'Addendum' })
    expect(r2.id).toBe(r1.id)
    expect(r2.revisions.map((x) => x.revisionNo)).toEqual([2, 1])

    const issued2 = issueReportRevision(t.ctx, dir, { revisionId: r2.revisions[0].id })
    expect(issued2.revisions.find((x) => x.revisionNo === 2)?.status).toBe('ISSUED')
    expect(issued2.revisions.find((x) => x.revisionNo === 1)?.status).toBe('SUPERSEDED')

    const f1 = resolveReportFile(t.ctx, dir, rev1Id)
    expect(existsSync(f1.path)).toBe(true)

    expect(() => t.ctx.db.exec('DELETE FROM report_revisions')).toThrow(/cannot be deleted/)

    // Tamper detection
    writeFileSync(f1.path, 'corrupted')
    expect(() => resolveReportFile(t.ctx, dir, rev1Id)).toThrow(/Integrity/)
  })

  it('enforces permissions and project access scoping', async () => {
    await expect(generateReport(t.ctx, tech, { projectId, reportKind: 'CONSOLIDATED_PROJECT' })).rejects.toThrow(/permission/)
    const r = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: labId })
    expect(listReports(t.ctx.db, eng)).toHaveLength(1)
    expect(listReports(t.ctx.db, outsider)).toHaveLength(0)
    expect(() => resolveReportFile(t.ctx, outsider, r.revisions[0].id)).toThrow(/access/)
  })
})

describe('migration from Phase 6 database', () => {
  it('upgrades a v6 database to v7 cleanly', () => {
    const file = join(t.ctx.dataDir, 'v6.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    for (let i = 0; i < 6; i++) old.exec(migrations[i].sql)
    old.exec('PRAGMA user_version = 6')
    expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
    expect(old.prepare("SELECT name FROM sqlite_master WHERE name IN ('reports','report_revisions')").all()).toHaveLength(2)
    old.close()
  })
})
