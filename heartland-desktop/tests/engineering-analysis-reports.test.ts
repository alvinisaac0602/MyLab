import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { AppContext } from '../src/main/context'
import { currentSchemaVersion, openDatabase } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { verifyAuditChain } from '../src/main/services/audit'
import { createSpecLimit } from '../src/main/services/analysis'
import { createClient } from '../src/main/services/clients'
import { createSpecSet, saveAssessment, transitionAssessment } from '../src/main/services/engineeringAnalysis'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements, submitFieldTest } from '../src/main/services/fieldTests'
import { createLaboratoryProfile, setActiveLaboratoryProfile } from '../src/main/services/laboratoryProfiles'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { createProject } from '../src/main/services/projects'
import { approveTest } from '../src/main/services/qa'
import { generateReport, issueReportRevision, listReports, resolveReportFile } from '../src/main/services/reports'
import { createSample } from '../src/main/services/samples'
import { createLocation } from '../src/main/services/sitedata'
import { updateUserSignature } from '../src/main/services/users'
import { makeCtx, seedDirector, seedUser } from './helpers'

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function extractPdfText(buf: Buffer): string {
  const raw = buf.toString('latin1')
  const out: string[] = [raw]
  let pos = 0
  while ((pos = raw.indexOf('stream', pos)) !== -1) {
    const nl = raw.indexOf('\n', pos)
    const end = raw.indexOf('endstream', nl + 1)
    if (nl === -1 || end === -1) break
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
        /* skip non-zlib stream */
      }
    }
    pos = end + 9
  }
  return out.join('\n').replace(/\s+/g, ' ')
}

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

describe('Engineering Analysis Report-Generation Integration (v22 + PDF + Branding + Revisions)', () => {
  it('upgrades existing v21 database safely to v22 while preserving reports & revisions and accepting ENGINEERING_ANALYSIS', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mylab-v22-mig-'))
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
    mkdirSync(join(dir, 'db'), { recursive: true })
    mkdirSync(join(dir, 'backups'), { recursive: true })
    const dbPath = join(dir, 'db', 'heartland.sqlite')

    const v21 = openDatabase(dbPath)
    for (const m of migrations.filter((x) => x.version <= 21)) v21.exec(m.sql)
    v21.exec('PRAGMA user_version = 21')
    v21.exec(`
      INSERT INTO clients (id, name) VALUES (1, 'Transport Ministry');
      INSERT INTO projects (id, reference, name, client_id, location, project_type)
      VALUES (1, 'PRJ-V21', 'V21 Trunk Project', 1, 'East Corridor', 'Road and Pavement');
      INSERT INTO reports (id, project_id, report_kind, report_reference, title)
      VALUES (1, 1, 'SOIL_SUMMARY', 'RPT-0001', 'Preserved V21 Soil Report');
      INSERT INTO report_revisions (id, report_id, revision_no, status, file_name, stored_name, size_bytes, sha256, prepared_by_name)
      VALUES (1, 1, 1, 'ISSUED', 'RPT-0001-rev1.pdf', 'abc.pdf', 2048, 'deadbeef', 'Initial Analyst');
    `)
    v21.close()

    const ctx = new AppContext(dir)
    cleanups.push(() => {
      try {
        ctx.close()
      } catch {
        /* closed */
      }
    })

    expect(currentSchemaVersion(ctx.db)).toBe(migrations[migrations.length - 1].version)
    expect(ctx.db.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }])
    expect(ctx.db.prepare('PRAGMA foreign_key_check').all()).toEqual([])

    expect(ctx.db.prepare('SELECT report_kind, title FROM reports WHERE id = 1').get()).toEqual({
      report_kind: 'SOIL_SUMMARY',
      title: 'Preserved V21 Soil Report'
    })
    expect(ctx.db.prepare('SELECT status, sha256 FROM report_revisions WHERE id = 1').get()).toEqual({
      status: 'ISSUED',
      sha256: 'deadbeef'
    })

    // ENGINEERING_ANALYSIS row accepted cleanly under new CHECK constraint
    ctx.db
      .prepare(
        "INSERT INTO reports (project_id, report_kind, report_reference, title) VALUES (1, 'ENGINEERING_ANALYSIS', 'RPT-0002', 'Analysis Report')"
      )
      .run()
    expect(
      ctx.db.prepare("SELECT report_kind FROM reports WHERE report_reference = 'RPT-0002'").get()
    ).toEqual({ report_kind: 'ENGINEERING_ANALYSIS' })
  })

  it('generates laboratory-branded ENGINEERING_ANALYSIS PDFs with charts, revisions, RBAC, and coexistence', async () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const dir = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, dir, 'eng_rep', 'ENGINEER')
    const outsiderEng = await seedUser(t.ctx, dir, 'eng_other', 'ENGINEER')
    const tech = await seedUser(t.ctx, dir, 'tech_rep', 'TECHNICIAN')

    updateUserSignature(t.ctx.db, eng, eng.id, { signatureDataUrl: TINY_PNG, stampDataUrl: null })
    updateUserSignature(t.ctx.db, dir, dir.id, { signatureDataUrl: TINY_PNG, stampDataUrl: TINY_PNG })

    const clientId = createClient(t.ctx.db, dir, {
      name: 'National Civil Authority',
      address: '100 Engineering Plaza',
      email: 'projects@nca.example'
    }).id

    const projectId = createProject(t.ctx.db, dir, {
      name: 'Highway Interchange & Bridge Works',
      clientId,
      location: 'Km 14+200',
      projectType: 'Road and Pavement',
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    // Empty project rejects ENGINEERING_ANALYSIS with clear validation message
    await expect(generateReport(t.ctx, eng, { projectId, reportKind: 'ENGINEERING_ANALYSIS' })).rejects.toThrow(
      /No calculated test results or engineering assessments/
    )

    // Populate multi-material tests
    const locId = createLocation(t.ctx.db, tech, { projectId, name: 'Abutment East TP-01' }).id
    const soilSampleId = createSample(t.ctx.db, tech, { projectId, locationId: locId, sampleType: 'BULK' }).id
    const cubeSampleId = createSample(t.ctx.db, tech, { projectId, locationId: locId, sampleType: 'CONCRETE_CUBE' }).id
    const faSampleId = createSample(t.ctx.db, tech, { projectId, locationId: locId, sampleType: 'BULK' }).id

    const sieveStd = listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    const sieve = createLabTest(t.ctx.db, tech, { projectId, sampleId: soilSampleId, testTypeCode: 'SIEVE_ANALYSIS', standardEditionId: sieveStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieve.id,
      rawInput: {
        totalDryMassG: 1000,
        panMassG: 50,
        washingUsed: false,
        sieves: [
          { sieveSizeMm: 19, massRetainedG: 0 },
          { sieveSizeMm: 4.75, massRetainedG: 200 },
          { sieveSizeMm: 2.0, massRetainedG: 200 },
          { sieveSizeMm: 0.425, massRetainedG: 300 },
          { sieveSizeMm: 0.075, massRetainedG: 250 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: sieve.id })
    submitLabTest(t.ctx.db, tech, { id: sieve.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: sieve.id, comments: 'Approved' })

    const attStd = listStandards(t.ctx.db, { testTypeCode: 'ATTERBERG_LIMITS' })[0].id
    const att = createLabTest(t.ctx.db, tech, { projectId, sampleId: soilSampleId, testTypeCode: 'ATTERBERG_LIMITS', standardEditionId: attStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: att.id,
      rawInput: {
        method: 'CASAGRANDE',
        nonPlastic: false,
        llTrials: [
          { containerId: 'L1', blows: 16, containerMassG: 15, wetSoilPlusContainerG: 37, drySoilPlusContainerG: 31 },
          { containerId: 'L2', blows: 22, containerMassG: 15, wetSoilPlusContainerG: 36, drySoilPlusContainerG: 30.6 },
          { containerId: 'L3', blows: 28, containerMassG: 15, wetSoilPlusContainerG: 35, drySoilPlusContainerG: 30.2 },
          { containerId: 'L4', blows: 34, containerMassG: 15, wetSoilPlusContainerG: 34, drySoilPlusContainerG: 29.8 }
        ],
        plTrials: [
          { containerId: 'P1', containerMassG: 15, wetSoilPlusContainerG: 27, drySoilPlusContainerG: 25.1 },
          { containerId: 'P2', containerMassG: 15, wetSoilPlusContainerG: 27.2, drySoilPlusContainerG: 25.2 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: att.id })
    submitLabTest(t.ctx.db, tech, { id: att.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: att.id, comments: 'Approved' })

    const cubeStd = listStandards(t.ctx.db, { testTypeCode: 'CUBE_CRUSHING' })[0].id
    const cube = createLabTest(t.ctx.db, tech, { projectId, sampleId: cubeSampleId, testTypeCode: 'CUBE_CRUSHING', standardEditionId: cubeStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cube.id,
      rawInput: {
        concreteGrade: 'C30',
        mixRatioOrClass: '1:1.5:3',
        castingDate: '2026-03-01',
        testingDate: '2026-03-29',
        ageDays: 28,
        curingCondition: 'Water Tank',
        targetStrengthMpa: 30,
        specimens: [
          { cubeId: 'A1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8100, failureLoadKn: 720, failureMode: 'Satisfactory', requiredStrengthMpa: 30 },
          { cubeId: 'A2', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8120, failureLoadKn: 742, failureMode: 'Satisfactory', requiredStrengthMpa: 30 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cube.id })
    submitLabTest(t.ctx.db, tech, { id: cube.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: cube.id, comments: 'Approved' })

    const faStd = listStandards(t.ctx.db, { testTypeCode: 'FA_SIEVE_ANALYSIS' })[0].id
    const fa = createLabTest(t.ctx.db, tech, { projectId, sampleId: faSampleId, testTypeCode: 'FA_SIEVE_ANALYSIS', standardEditionId: faStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: fa.id,
      rawInput: {
        sampleDescription: 'River sand',
        totalDryMassG: 500,
        panMassG: 15,
        washingUsed: false,
        sieves: [
          { sieveSizeMm: 4.75, massRetainedG: 20 },
          { sieveSizeMm: 2.36, massRetainedG: 65 },
          { sieveSizeMm: 0.6, massRetainedG: 200 },
          { sieveSizeMm: 0.075, massRetainedG: 200 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: fa.id })

    const dcpStd = listFieldStandards(t.ctx.db, { testTypeCode: 'DCP' })[0].id
    const dcp = createFieldTest(t.ctx.db, tech, { projectId, locationId: locId, testTypeCode: 'DCP', standardEditionId: dcpStd })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: dcp.id,
      rawInput: {
        initialDepthMm: 0,
        soilProfileNotes: 'Firm clayey sand',
        includeEmpiricalCbrEstimate: true,
        readings: [
          { cumulativeBlows: 0, penetrationMm: 0 },
          { cumulativeBlows: 5, penetrationMm: 55 },
          { cumulativeBlows: 15, penetrationMm: 165 }
        ]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: dcp.id })
    submitFieldTest(t.ctx.db, tech, { id: dcp.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: dcp.id, comments: 'Approved' })

    const specSet = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Corridor Subgrade & Concrete Spec',
      materialCategory: 'GENERAL',
      standardCode: 'BS 1377',
      editionYear: '2022'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: specSet.id,
      materialCategory: 'CONCRETE',
      name: 'Grade C30 Min Strength',
      testTypeCode: 'CUBE_CRUSHING',
      parameterKey: 'averageStrengthMpa',
      minValue: 30,
      maxValue: null,
      units: 'MPa'
    })

    const draftAssessment = saveAssessment(t.ctx.db, eng, {
      projectId,
      scope: 'PROJECT_WIDE',
      materialCategory: 'PROJECT_WIDE',
      specificationSetId: specSet.id,
      title: 'Interchange Alignment Geotechnical & Concrete Assessment',
      observations: 'Subgrade classifies as sandy clay/silt with uniform DCP profile.',
      findings: 'Concrete C30 cubes satisfy 28-day target strength >= 30 MPa.',
      recommendations: 'Proceed with layer proof rolling prior to base placement.',
      limitations: 'Foundation design requires full borehole CPT/SPT deep exploration.'
    })
    transitionAssessment(t.ctx.db, eng, { id: draftAssessment.id, action: 'SUBMITTED' })
    transitionAssessment(t.ctx.db, dir, { id: draftAssessment.id, action: 'APPROVED' })

    // RBAC checks
    await expect(generateReport(t.ctx, tech, { projectId, reportKind: 'ENGINEERING_ANALYSIS' })).rejects.toThrow(/permission/)
    await expect(generateReport(t.ctx, outsiderEng, { projectId, reportKind: 'ENGINEERING_ANALYSIS' })).rejects.toThrow(/access/)

    // Profile 1: Atlas GeoTesting Lab (Independent)
    createLaboratoryProfile(t.ctx.db, dir, {
      code: 'ATLAS-GEO',
      name: 'Atlas GeoTesting Lab',
      tagline: 'Independent Soil & Concrete Mechanics',
      logoDataUrl: TINY_PNG,
      address: '44 Geotech Avenue',
      physicalLocation: 'Entebbe Industrial Park',
      country: 'Uganda',
      telephone: '+256 701 000 111',
      email: 'lab@atlasgeo.example',
      website: 'https://atlasgeo.example',
      registrationNumber: 'REG-ATL-901',
      accreditationInfo: 'ISO/IEC 17025 DEMO',
      reportHeader: 'ATLAS GEOTESTING LAB',
      reportFooter: 'Atlas GeoTesting Lab',
      reportIdPrefix: 'ATL',
      reportDisclaimer1: '1 Atlas Disclaimer: applies only to tested specimens.',
      reportDisclaimer2: '2 Atlas Confidentiality Notice.',
      showSignatures: true,
      showStamp: true,
      stampDataUrl: TINY_PNG,
      useLegacyCrest: false,
      defaultUnitsSystem: 'SI',
      enabledModules: [],
      applicableStandards: [],
      dateFormat: 'YYYY-MM-DD',
      decimalPlaces: 2,
      reportPreferences: {},
      activateImmediately: true
    })

    const rep1 = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'ENGINEERING_ANALYSIS',
      approvedOnly: false,
      specificationSetId: specSet.id,
      assessmentId: draftAssessment.id
    })
    expect(rep1.reportKind).toBe('ENGINEERING_ANALYSIS')
    expect(rep1.revisions[0].revisionNo).toBe(1)
    expect(rep1.revisions[0].status).toBe('DRAFT')

    const file1 = resolveReportFile(t.ctx, eng, rep1.revisions[0].id)
    expect(existsSync(file1.path)).toBe(true)
    const buf1 = readFileSync(file1.path)
    expect(buf1.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    const text1 = extractPdfText(buf1)
    expect(text1).toContain('ATLAS GEOTESTING LAB')
    expect(text1.toUpperCase()).toContain('INTERCHANGE ALIGNMENT GEOTECHNICAL & CONCRETE ASSESSMENT')
    expect(text1).toContain('Corridor Subgrade & Concrete Spec')
    expect(text1).toContain('MyLab')
    expect(text1.toLowerCase()).not.toContain('heartland')

    // Issue Rev 1 cleanly
    const issued = issueReportRevision(t.ctx, dir, { revisionId: rep1.revisions[0].id, notes: 'Approved for release' })
    expect(issued.revisions[0].status).toBe('ISSUED')

    // Profile 2: Savannah Materials Engineering (Independent) + Rev 2
    const savannah = createLaboratoryProfile(t.ctx.db, dir, {
      code: 'SAVANNAH-MAT',
      name: 'Savannah Materials Engineering',
      tagline: 'Civil Materials Consultancy',
      logoDataUrl: TINY_PNG,
      address: '99 Acacia Road',
      physicalLocation: 'Arusha North',
      country: 'Tanzania',
      telephone: '+255 755 222 333',
      email: 'quality@savannah.example',
      website: 'https://savannah.example',
      registrationNumber: 'REG-SAV-204',
      accreditationInfo: 'TBS/TEST/404',
      reportHeader: 'SAVANNAH MATERIALS ENGINEERING',
      reportFooter: 'Savannah Materials Engineering',
      reportIdPrefix: 'SAV',
      reportDisclaimer1: '1 Savannah Disclaimer.',
      reportDisclaimer2: '2 Savannah Reproduction Clause.',
      showSignatures: true,
      showStamp: true,
      stampDataUrl: TINY_PNG,
      useLegacyCrest: false,
      defaultUnitsSystem: 'SI',
      enabledModules: [],
      applicableStandards: [],
      dateFormat: 'YYYY-MM-DD',
      decimalPlaces: 2,
      reportPreferences: {},
      activateImmediately: false
    })
    setActiveLaboratoryProfile(t.ctx.db, dir, savannah.id)

    const rep2 = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'ENGINEERING_ANALYSIS',
      approvedOnly: true,
      specificationSetId: specSet.id
    })
    expect(rep2.id).toBe(rep1.id)
    const rev2 = rep2.revisions.find((r) => r.revisionNo === 2)!
    expect(rev2).toBeDefined()
    const buf2 = readFileSync(resolveReportFile(t.ctx, eng, rev2.id).path)
    const text2 = extractPdfText(buf2)
    expect(text2).toContain('SAVANNAH MATERIALS ENGINEERING')
    expect(text2).not.toContain('ATLAS GEOTESTING LAB')
    expect(text2.toLowerCase()).not.toContain('heartland')

    // Coexistence check: existing CONSOLIDATED_PROJECT & SOIL_SUMMARY reports continue generating normally
    const consolidated = await generateReport(t.ctx, dir, { projectId, reportKind: 'CONSOLIDATED_PROJECT', approvedOnly: true })
    const soilSummary = await generateReport(t.ctx, dir, { projectId, reportKind: 'SOIL_SUMMARY' })
    expect(readFileSync(resolveReportFile(t.ctx, dir, consolidated.revisions[0].id).path).subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(readFileSync(resolveReportFile(t.ctx, dir, soilSummary.revisions[0].id).path).subarray(0, 5).toString('ascii')).toBe('%PDF-')

    expect(listReports(t.ctx.db, eng, { projectId }).some((r) => r.reportKind === 'ENGINEERING_ANALYSIS')).toBe(true)
    expect(verifyAuditChain(t.ctx.db).valid).toBe(true)
  })
})
