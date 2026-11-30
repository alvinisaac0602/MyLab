import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import { createSample } from '../src/main/services/samples'
import { calculateLabTest, createLabTest, listLabTests, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements } from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import {
  generateReport,
  getReportPreviewBase64,
  issueReportRevision,
  listReports,
  previewCubeCertificatePdf,
  previewFdtCertificatePdf,
  resolveReportFile
} from '../src/main/services/reports'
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

  it('separates Concrete Cube Crushing from Soils and generates Landscape A4 Heartland Cube Certificates', async () => {
    const client = createClient(t.ctx.db, dir, {
      name: 'UPDF Engineers Brigade',
      address: 'Mandela National Stadium',
      phone: '0774209799'
    })
    const cubeProjId = createProject(t.ctx.db, dir, {
      name: 'Proposed Expansion and Upgrade Works of Mandela National Stadium, Phase II',
      clientId: client.id,
      location: 'Namboole',
      projectType: 'Concrete Quality Control',
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id
    const cubeSampleId = createSample(t.ctx.db, tech, {
      projectId: cubeProjId,
      sampleType: 'CONCRETE_CUBE',
      description: 'Foundation concrete cubes'
    }).id

    const cubeStd = listStandards(t.ctx.db, { testTypeCode: 'CUBE_CRUSHING' })[0]
    const cubeTest = createLabTest(t.ctx.db, tech, {
      projectId: cubeProjId,
      sampleId: cubeSampleId,
      testTypeCode: 'CUBE_CRUSHING',
      standardEditionId: cubeStd.id
    })
    expect(cubeTest.subCategory).toBe('CONCRETE')
    expect(listLabTests(t.ctx.db, tech, { subCategory: 'CONCRETE' }).map((x) => x.id)).toEqual([cubeTest.id])
    expect(listLabTests(t.ctx.db, tech, { subCategory: 'SOIL' }).map((x) => x.id)).toEqual([labId])

    saveLabMeasurements(t.ctx.db, tech, {
      id: cubeTest.id,
      rawInput: {
        certificateNo: 'HEL/CERT/26/09-128',
        sampleReceptionDate: '2026-08-26',
        reportIssueDate: '2026-08-26',
        sampler: 'CLIENT',
        quantityReceived: '3 CUBES',
        preparedBy: 'Nyanjura Sonia',
        reviewedBy: 'Brendah Iribagiza',
        approvedBy: 'Eng. Ojambo Lawrence',
        concreteGrade: 'C25',
        targetStrengthMpa: 25,
        castingDate: '2026-08-19',
        testingDate: '2026-08-26',
        curingCondition: 'Water tank 20±2 °C',
        specimens: [
          {
            cubeId: 'HEL/26/08/301',
            testItem: 'Foundation for roof and facade, lapping starters at grids 27, 29 and 30',
            dateMade: '2026-08-19',
            dateTested: '2026-08-26',
            lengthMm: 150,
            widthMm: 150,
            heightMm: 150,
            massG: 7975,
            failureLoadKn: 757.78,
            failureMode: 'Satisfactory'
          },
          {
            cubeId: 'HEL/26/08/302',
            testItem: 'Foundation for roof and facade, lapping starters at grids 27, 29 and 30',
            dateMade: '2026-08-19',
            dateTested: '2026-08-26',
            lengthMm: 150,
            widthMm: 150,
            heightMm: 150,
            massG: 8305,
            failureLoadKn: 747.8,
            failureMode: 'Satisfactory'
          },
          {
            cubeId: 'HEL/26/08/303',
            testItem: 'Foundation for roof and facade, lapping starters at grids 27, 29 and 30',
            dateMade: '2026-08-19',
            dateTested: '2026-08-26',
            lengthMm: 150,
            widthMm: 150,
            heightMm: 150,
            massG: 7975,
            failureLoadKn: 689.35,
            requiredStrengthMpa: 32,
            failureMode: 'Satisfactory'
          }
        ]
      }
    })
    const calcCube = calculateLabTest(t.ctx.db, tech, { id: cubeTest.id })
    const calcRes = calcCube.resultsHistory[0].results as {
      specimens: { status?: string | null; requiredStrengthMpa?: number | null }[]
      meetsTarget: boolean | null
    }
    expect(calcRes.specimens.map((s) => s.status)).toEqual(['PASS', 'PASS', 'FAIL'])
    expect(calcRes.meetsTarget).toBe(false)

    // Technician can preview & export the certificate directly without reports.generate
    const techPreview = await previewCubeCertificatePdf(t.ctx.db, tech, cubeTest.id)
    const techBytes = Buffer.from(techPreview.base64, 'base64')
    expect(techBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(techBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')

    // Outsider cannot access certificate preview
    await expect(previewCubeCertificatePdf(t.ctx.db, outsider, cubeTest.id)).rejects.toThrow(/access/)

    // Engineer generates controlled INDIVIDUAL_LAB certificate report
    const certReport = await generateReport(t.ctx, eng, {
      projectId: cubeProjId,
      reportKind: 'INDIVIDUAL_LAB',
      targetId: cubeTest.id
    })
    expect(certReport.title).toContain('HEL/CERT/26/09-128')
    const certFile = resolveReportFile(t.ctx, eng, certReport.revisions[0].id)
    const certBytes = readFileSync(certFile.path)
    expect(certBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(certBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')
  })

  it('issues Landscape A4 Heartland FDT Certificate PDF with Tray 1 and Tray 2 sand densities', async () => {
    const fdtStd = listFieldStandards(t.ctx.db, { testTypeCode: 'FDT' })[0].id
    const ft = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId,
      testTypeCode: 'FDT',
      standardEditionId: fdtStd
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: ft.id,
      rawInput: {
        certificateNo: 'HEL/CERT/FDT/26-01',
        reportIssueDate: '2026-08-26',
        preparedBy: 'Tech One',
        reviewedBy: 'Eng Review',
        approvedBy: 'Director Sign',
        labRefNo: 'HEL/26/FDT/15',
        materialDescription: 'Murram Subbase',
        structureLayer: 'Subbase',
        testPosition: 'CH 0+200 – CH 0+400',
        minCompactionSpecPct: 95,
        sandBulkDensityMgM3: 1.35,
        coneCorrectionMassG: 820,
        initialSandPlusCylinderMassG: 7500,
        finalSandPlusCylinderMassG: 3585,
        wetExcavatedSoilMassG: 4830,
        moistureMode: 'OVEN_DRY',
        directMoisturePct: null,
        containerMassG: 13.5,
        wetSoilPlusContainerG: 266.5,
        drySoilPlusContainerG: 240.7,
        mddMgM3: 1.8568,
        trayCalibrations: [
          { trayNumber: 'TRAY 1', sandBulkDensityMgM3: 1.35, coneCorrectionMassG: 826.2 },
          { trayNumber: 'TRAY 2', sandBulkDensityMgM3: 1.425, coneCorrectionMassG: 826.2 }
        ],
        points: [
          {
            pointId: 'TP1',
            trayNumber: 'TRAY 1',
            massOfSandG: 7500,
            massOfResidueG: 3585,
            coneCorrectionMassG: 826.2,
            sandBulkDensityMgM3: 1.35,
            wetExcavatedSoilMassG: 4830,
            mddMgM3: 1.8568,
            containers: [{ containerNo: 'A1', wetPlusContainerG: 266.5, dryPlusContainerG: 240.7, containerMassG: 13.5 }]
          },
          {
            pointId: 'TP2',
            trayNumber: 'TRAY 2',
            massOfSandG: 7500,
            massOfResidueG: 3120,
            coneCorrectionMassG: 826.2,
            sandBulkDensityMgM3: 1.425,
            wetExcavatedSoilMassG: 5330,
            mddMgM3: 1.8568,
            containers: [{ containerNo: 'B1', wetPlusContainerG: 256.3, dryPlusContainerG: 228.8, containerMassG: 13.5 }]
          },
          {
            pointId: 'TP3',
            trayNumber: 'TRAY 1',
            massOfSandG: 7500,
            massOfResidueG: 3745,
            coneCorrectionMassG: 826.2,
            sandBulkDensityMgM3: 1.35,
            wetExcavatedSoilMassG: 4520,
            mddMgM3: 1.8568,
            containers: [{ containerNo: 'C1', wetPlusContainerG: 251.2, dryPlusContainerG: 234.5, containerMassG: 13.5 }]
          }
        ]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: ft.id })

    const techCert = await previewFdtCertificatePdf(t.ctx.db, tech, ft.id)
    const techBytes = Buffer.from(techCert.base64, 'base64')
    expect(techBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(techBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')

    await expect(previewFdtCertificatePdf(t.ctx.db, outsider, ft.id)).rejects.toThrow(/access/)

    const fdtReport = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'INDIVIDUAL_FIELD',
      targetId: ft.id
    })
    expect(fdtReport.title).toContain('HEL/CERT/FDT/26-01')
    const fdtFile = resolveReportFile(t.ctx, eng, fdtReport.revisions[0].id)
    const fdtBytes = readFileSync(fdtFile.path)
    expect(fdtBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(fdtBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')
  })
})

describe('migration from Phase 6 and v14 databases', () => {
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

  it('upgrades a populated v14 database to v15 cleanly with FK integrity intact', () => {
    const file = join(t.ctx.dataDir, 'v14.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    for (let i = 0; i < 14; i++) old.exec(migrations[i].sql)
    old.exec('PRAGMA user_version = 14')
    old.exec(`
      INSERT INTO test_types (code, name, category, sub_category, is_implemented) VALUES
        ('SIEVE_ANALYSIS', 'Sieve Analysis', 'LABORATORY', 'SOIL_CONCRETE', 1),
        ('CUBE_CRUSHING', 'Concrete Cube Crushing', 'LABORATORY', 'SOIL_CONCRETE', 1);
      INSERT INTO standards (code, body, title) VALUES ('BS EN 12390-3', 'EN', 'Concrete cubes');
      INSERT INTO standard_editions (standard_id, test_type_code, edition_year, test_method)
        VALUES (1, 'CUBE_CRUSHING', '2019', 'Compressive strength');
    `)
    expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
    expect(old.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    const cubeCat = old.prepare("SELECT sub_category FROM test_types WHERE code = 'CUBE_CRUSHING'").get() as {
      sub_category: string
    }
    const soilCat = old.prepare("SELECT sub_category FROM test_types WHERE code = 'SIEVE_ANALYSIS'").get() as {
      sub_category: string
    }
    expect(cubeCat.sub_category).toBe('CONCRETE')
    expect(soilCat.sub_category).toBe('SOIL')
    old.close()
  })
})
