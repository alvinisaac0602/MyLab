import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import { createSample, listSamples } from '../src/main/services/samples'
import {
  calculateLabTest,
  createLabTest,
  getLabTest,
  listLabTests,
  listStandards,
  saveLabMeasurements,
  submitLabTest
} from '../src/main/services/labTests'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements } from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import { createLaboratoryProfile, setActiveLaboratoryProfile } from '../src/main/services/laboratoryProfiles'
import { getSettings, updateSettings } from '../src/main/services/settings'
import { updateUserSignature } from '../src/main/services/users'
import { buildCoarseAggregateCertificateData } from '../src/main/reports/coarseAggregateCertificate'
import { buildFineAggregateCertificateData } from '../src/main/reports/fineAggregateCertificate'
import { buildSoilSummaryData } from '../src/main/reports/soilSummary'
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
import type { LabRawInput, LabTestTypeCode } from '../src/shared/lab'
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

  it('combines approved coarse aggregate tests by sample and uses the latest approved repeat', async () => {
    const createApprovedTest = (testTypeCode: LabTestTypeCode, testDate: string, rawInput: LabRawInput) => {
      const standardEditionId = listStandards(t.ctx.db, { testTypeCode })[0].id
      const test = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode, standardEditionId, testDate })
      saveLabMeasurements(t.ctx.db, tech, { id: test.id, rawInput })
      calculateLabTest(t.ctx.db, tech, { id: test.id })
      submitLabTest(t.ctx.db, tech, { id: test.id })
      approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: test.id, comments: 'Approved for certificate' })
      return getLabTest(t.ctx.db, eng, test.id)
    }

    const sieve = createApprovedTest('CA_SIEVE_ANALYSIS', '2026-03-01', {
      sampleDescription: 'Rackton Ballast',
      totalDryMassG: 1000,
      panMassG: 0,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 63, massRetainedG: 0 },
        { sieveSizeMm: 50, massRetainedG: 0 },
        { sieveSizeMm: 31.5, massRetainedG: 50 },
        { sieveSizeMm: 22.4, massRetainedG: 250 },
        { sieveSizeMm: 16, massRetainedG: 400 },
        { sieveSizeMm: 10, massRetainedG: 200 },
        { sieveSizeMm: 4.75, massRetainedG: 100 }
      ]
    })
    const flakiness = createApprovedTest('CA_FLAKINESS', '2026-03-01', {
      observations: '',
      sampleDescription: 'Rackton Ballast',
      fractions: [
        { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 1000, gaugeMassG: 150 },
        { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', fractionMassG: 1000, gaugeMassG: 250 }
      ]
    })
    const earlierLa = createApprovedTest('CA_LA_ABRASION', '2026-03-01', {
      grading: 'B',
      revolutions: 500,
      steelBallCount: 11,
      abrasiveChargeMassG: 4584,
      initialMassG: 5000,
      finalRetainedMassG: 3900,
      testSieveMm: 1.7,
      observations: ''
    })
    const latestLa = createApprovedTest('CA_LA_ABRASION', '2026-04-01', {
      grading: 'B',
      revolutions: 500,
      steelBallCount: 11,
      abrasiveChargeMassG: 4584,
      initialMassG: 5000,
      finalRetainedMassG: 3750,
      testSieveMm: 1.7,
      observations: ''
    })
    const acv = createApprovedTest('CA_ACV', '2026-03-01', {
      observations: '',
      sampleDescription: 'Rackton Ballast',
      trials: [
        { trialId: 'T1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 500 },
        { trialId: 'T2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 510 }
      ]
    })

    const certificateData = buildCoarseAggregateCertificateData(
      [sieve, flakiness, earlierLa, latestLa, acv],
      listSamples(t.ctx.db, eng, { projectId })
    )
    expect(certificateData.samples).toHaveLength(1)
    expect(certificateData.samples[0].sampleReference).toBe(sieve.sampleReference)
    expect(certificateData.samples[0].tests.CA_LA_ABRASION?.id).toBe(latestLa.id)
    expect(certificateData.supplementaryTests.map((test) => test.id)).toContain(acv.id)

    const report = await generateReport(t.ctx, eng, { projectId, reportKind: 'COARSE_AGGREGATE_CERTIFICATE' })
    expect(report.reportKind).toBe('COARSE_AGGREGATE_CERTIFICATE')
    const reportFile = resolveReportFile(t.ctx, eng, report.revisions[0].id)
    expect(readFileSync(reportFile.path).subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(report.revisions[0].sizeBytes).toBeGreaterThan(1500)
  })

  it('requires approved coarse aggregate results for a coarse aggregate certificate', async () => {
    await expect(generateReport(t.ctx, eng, { projectId, reportKind: 'COARSE_AGGREGATE_CERTIFICATE' })).rejects.toThrow(
      /No QA-approved coarse aggregate results/
    )
  })

  it('combines the latest approved fine aggregate results by sample and generates the workbook-style certificate', async () => {
    const createApprovedTest = (testTypeCode: LabTestTypeCode, testDate: string, rawInput: LabRawInput) => {
      const standardEditionId = listStandards(t.ctx.db, { testTypeCode })[0].id
      const test = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode, standardEditionId, testDate })
      saveLabMeasurements(t.ctx.db, tech, { id: test.id, rawInput })
      calculateLabTest(t.ctx.db, tech, { id: test.id })
      submitLabTest(t.ctx.db, tech, { id: test.id })
      approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: test.id, comments: 'Approved for certificate' })
      return getLabTest(t.ctx.db, eng, test.id)
    }

    const sieveInput: LabRawInput = {
      sampleDescription: 'Washed river sand',
      totalDryMassG: 500,
      panMassG: 10,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 10, massRetainedG: 0 },
        { sieveSizeMm: 6.3, massRetainedG: 0 },
        { sieveSizeMm: 4.75, massRetainedG: 20 },
        { sieveSizeMm: 3.36, massRetainedG: 0 },
        { sieveSizeMm: 2.36, massRetainedG: 55 },
        { sieveSizeMm: 2, massRetainedG: 0 },
        { sieveSizeMm: 1.18, massRetainedG: 95 },
        { sieveSizeMm: 1, massRetainedG: 0 },
        { sieveSizeMm: 0.6, massRetainedG: 140 },
        { sieveSizeMm: 0.425, massRetainedG: 0 },
        { sieveSizeMm: 0.3, massRetainedG: 110 },
        { sieveSizeMm: 0.15, massRetainedG: 50 },
        { sieveSizeMm: 0.075, massRetainedG: 18 }
      ]
    }
    const earlierSieve = createApprovedTest('FA_SIEVE_ANALYSIS', '2026-03-01', sieveInput)
    const latestSieve = createApprovedTest('FA_SIEVE_ANALYSIS', '2026-04-01', {
      ...sieveInput,
      sampleDescription: 'Washed river sand, verified'
    })
    const specificGravity = createApprovedTest('FA_SPECIFIC_GRAVITY', '2026-04-01', {
      sampleDescription: 'Washed river sand',
      trials: [
        {
          trialId: 'T1',
          ovenDryMassAG: 492,
          ssdMassBG: 500,
          pycnometerWaterMassCG: 650,
          pycnometerSampleWaterMassDG: 960,
          waterTempC: 23
        }
      ]
    })
    const moisture = createApprovedTest('FA_MOISTURE_CONTENT', '2026-04-01', {
      trials: [{ containerId: 'Tin-1', containerMassG: 20, wetSoilPlusContainerG: 145, drySoilPlusContainerG: 120 }]
    })
    const siltClay = createApprovedTest('FA_SILT_CLAY', '2026-04-01', {
      washingMethod: 'Decantation washing over 75 um sieve',
      observations: '',
      trials: [{ trialId: 'T1', initialDryMassG: 500, finalDryMassG: 485 }]
    })
    const passing0063 = createApprovedTest('FA_PASSING_0063', '2026-04-01', {
      source: 'River',
      sampleDescription: 'Washed river sand',
      specMaxPassingPct: 5,
      observations: '',
      trials: [
        { trialId: 'T1', initialDryMassAG: 500, dryMassAfterWashingBG: 483 },
        { trialId: 'T2', initialDryMassAG: 500, dryMassAfterWashingBG: 483 }
      ]
    })
    const bulking = createApprovedTest('FA_BULKING', '2026-04-01', {
      moistureCondition: 'Damp',
      observations: '',
      trials: [{ trialId: 'T1', initialWetVolumeMl: 250, saturatedVolumeMl: 200 }]
    })
    const organic = createApprovedTest('FA_ORGANIC_IMPURITIES', '2026-04-01', {
      preparationMethod: '3% NaOH 24h',
      colourObserved: 'PLATE_2',
      standardReference: 'Organic Plate No. 3',
      observations: 'Light straw supernatant',
      conclusion: 'SATISFACTORY'
    })
    const coarse = createApprovedTest('CA_ACV', '2026-04-01', {
      observations: '',
      sampleDescription: 'Coarse test should not be included',
      trials: [
        { trialId: 'T1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 500 },
        { trialId: 'T2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 510 }
      ]
    })

    const certificateData = buildFineAggregateCertificateData(
      [earlierSieve, latestSieve, specificGravity, moisture, siltClay, passing0063, bulking, organic, coarse],
      listSamples(t.ctx.db, eng, { projectId })
    )
    expect(certificateData.samples).toHaveLength(1)
    expect(certificateData.samples[0].tests.FA_SIEVE_ANALYSIS?.id).toBe(latestSieve.id)
    expect(Object.keys(certificateData.samples[0].tests).sort()).toEqual([
      'FA_BULKING',
      'FA_MOISTURE_CONTENT',
      'FA_ORGANIC_IMPURITIES',
      'FA_PASSING_0063',
      'FA_SIEVE_ANALYSIS',
      'FA_SILT_CLAY',
      'FA_SPECIFIC_GRAVITY'
    ])

    const report = await generateReport(t.ctx, eng, { projectId, reportKind: 'FINE_AGGREGATE_CERTIFICATE' })
    expect(report.reportKind).toBe('FINE_AGGREGATE_CERTIFICATE')
    const reportFile = resolveReportFile(t.ctx, eng, report.revisions[0].id)
    expect(readFileSync(reportFile.path).subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(report.revisions[0].sizeBytes).toBeGreaterThan(2000)
  })

  it('requires approved fine aggregate results for a fine aggregate certificate', async () => {
    await expect(generateReport(t.ctx, eng, { projectId, reportKind: 'FINE_AGGREGATE_CERTIFICATE' })).rejects.toThrow(
      /No QA-approved fine aggregate results/
    )
  })

  it('combines the latest approved soil results by sample and generates a standalone summary', async () => {
    const originalSieve = getLabTest(t.ctx.db, eng, labId)
    const sieve = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'SIEVE_ANALYSIS',
      standardEditionId: originalSieve.standardEditionId
    })
    saveLabMeasurements(t.ctx.db, tech, { id: sieve.id, rawInput: originalSieve.measurements[0].rawInput })
    calculateLabTest(t.ctx.db, tech, { id: sieve.id })
    submitLabTest(t.ctx.db, tech, { id: sieve.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: sieve.id, comments: 'Approved for soil summary' })
    const latestSieve = getLabTest(t.ctx.db, eng, sieve.id)

    const moisture = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: moisture.id,
      rawInput: { trials: [{ containerId: 'Tin-1', containerMassG: 20, wetSoilPlusContainerG: 145, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: moisture.id })
    submitLabTest(t.ctx.db, tech, { id: moisture.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: moisture.id, comments: 'Approved for soil summary' })
    const approvedMoisture = getLabTest(t.ctx.db, eng, moisture.id)

    const summary = buildSoilSummaryData(
      [originalSieve, latestSieve, approvedMoisture],
      listSamples(t.ctx.db, eng, { projectId })
    )
    expect(summary.samples).toHaveLength(1)
    expect(summary.samples[0].tests.SIEVE_ANALYSIS?.id).toBe(latestSieve.id)
    expect(summary.samples[0].tests.MOISTURE_CONTENT?.id).toBe(approvedMoisture.id)

    const report = await generateReport(t.ctx, eng, { projectId, reportKind: 'SOIL_SUMMARY' })
    expect(report.reportKind).toBe('SOIL_SUMMARY')
    const reportFile = resolveReportFile(t.ctx, eng, report.revisions[0].id)
    expect(readFileSync(reportFile.path).subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(report.revisions[0].sizeBytes).toBeGreaterThan(2000)
  })

  it('requires approved soil laboratory results for a soil summary', async () => {
    const clientId = createClient(t.ctx.db, dir, { name: 'Soil Summary Client' }).id
    const emptyProjectId = createProject(t.ctx.db, dir, {
      name: 'No Soil Results',
      clientId,
      location: 'Site C',
      projectType: 'Geotechnical Investigation',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id
    await expect(generateReport(t.ctx, eng, { projectId: emptyProjectId, reportKind: 'SOIL_SUMMARY' })).rejects.toThrow(
      /No QA-approved soil laboratory results/
    )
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

  it('embeds preparer/approver signatures and official lab stamp cleanly when generating & issuing reports', async () => {
    const TINY_PNG =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    updateUserSignature(t.ctx.db, dir, tech.id, { signatureDataUrl: TINY_PNG, stampDataUrl: null })
    updateUserSignature(t.ctx.db, dir, eng.id, { signatureDataUrl: TINY_PNG, stampDataUrl: TINY_PNG })
    const cur = getSettings(t.ctx.db)
    updateSettings(t.ctx.db, dir, { ...cur, laboratoryStampDataUrl: TINY_PNG })

    const gen = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: labId })
    const issued = await issueReportRevision(t.ctx, dir, { revisionId: gen.revisions[0].id })
    expect(issued.revisions[0].status).toBe('ISSUED')
    const file = resolveReportFile(t.ctx, dir, gen.revisions[0].id)
    expect(readFileSync(file.path).subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })

  it('dynamically brands PDF reports and certificates using at least two distinct laboratory profiles without Heartland leakage', async () => {
    const TINY_PNG =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

    // 1) Report generated under Profile 1: Heartland Engineering Services Laboratory
    setActiveLaboratoryProfile(t.ctx.db, dir, 1)
    const helRep = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: labId })
    const extractPdfText = (buf: Buffer): string => {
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
            /* skip non-zlib streams */
          }
        }
        pos = end + 9
      }
      return out.join('\n')
    }

    const helPdf = extractPdfText(readFileSync(resolveReportFile(t.ctx, dir, helRep.revisions[0].id).path))
    expect(helPdf).toContain('Heartland Engineering Services Laboratory')
    expect(helPdf).toContain('MyLab')

    // 2) Switch to Profile 2: Independent Laboratory (Meridian Civil Materials Lab)
    const meridian = createLaboratoryProfile(t.ctx.db, dir, {
      code: 'MERIDIAN-LAB',
      name: 'Meridian Civil Materials Lab',
      tagline: 'Independent Geotechnics & Concrete Testing',
      logoDataUrl: TINY_PNG,
      address: '84 Innovation Parkway',
      physicalLocation: 'Nairobi Industrial Zone',
      country: 'Kenya',
      telephone: '+254 700 888 123',
      email: 'reports@meridian-materials.example',
      website: 'https://meridian-materials.example',
      registrationNumber: 'REG-MCL-2026',
      accreditationInfo: 'KENAS/TEST/882',
      reportHeader: 'MERIDIAN CIVIL MATERIALS LAB',
      reportFooter: 'Meridian Civil Materials Lab',
      reportIdPrefix: 'MCL',
      reportDisclaimer1: '1 DISCLAIMER - Valid only for specimens tested at Meridian Civil Materials Lab.',
      reportDisclaimer2: '2 Reproduction prohibited without written consent from Meridian Civil Materials Lab.',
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
    expect(meridian.isSelectedActive).toBe(true)

    const merRep = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: labId })
    const merPdf = extractPdfText(readFileSync(resolveReportFile(t.ctx, dir, merRep.revisions[0].id).path))
    expect(merPdf).toContain('Meridian Civil Materials Lab')
    expect(merPdf).toContain('MyLab')
    expect(merPdf).not.toMatch(/Heartland/i)

    // Also test landscape certificate (FDT) with zero Heartland leakage
    const fdtStd = listFieldStandards(t.ctx.db, { testTypeCode: 'FDT' })[0].id
    const ft = createFieldTest(t.ctx.db, tech, { projectId, locationId, testTypeCode: 'FDT', standardEditionId: fdtStd })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: ft.id,
      rawInput: {
        sandBulkDensityMgM3: 1.35,
        coneCorrectionMassG: 826.2,
        initialSandPlusCylinderMassG: 7500,
        finalSandPlusCylinderMassG: 3585,
        wetExcavatedSoilMassG: 4830,
        moistureMode: 'OVEN_DRY',
        directMoisturePct: null,
        containerMassG: 13.5,
        wetSoilPlusContainerG: 266.5,
        drySoilPlusContainerG: 240.7,
        mddMgM3: 1.8568,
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
          }
        ]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: ft.id })
    const fdtCert = await previewFdtCertificatePdf(t.ctx.db, eng, ft.id)
    const fdtPdfText = extractPdfText(Buffer.from(fdtCert.base64, 'base64'))
    expect(fdtPdfText).toContain('MERIDIAN CIVIL MATERIALS LAB')
    expect(fdtPdfText).toContain('KENAS/TEST/882')
    expect(fdtPdfText).not.toMatch(/Heartland|Namugongo|UNBS\/LRS\/0046/i)
  })

  it('generates updated 33-column Summary Sheet TEST REPORT certificate for soil, individual lab, and consolidated project reports', async () => {
    const extractPdfText = (buf: Buffer): string => {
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
            /* skip non-zlib streams */
          }
        }
        pos = end + 9
      }
      return out.join('\n')
    }

    const createApprovedSoil = (testTypeCode: LabTestTypeCode, targetSampleId: number, rawInput: LabRawInput) => {
      const stdId = listStandards(t.ctx.db, { testTypeCode })[0].id
      const test = createLabTest(t.ctx.db, tech, { projectId, sampleId: targetSampleId, testTypeCode, standardEditionId: stdId })
      saveLabMeasurements(t.ctx.db, tech, { id: test.id, rawInput })
      calculateLabTest(t.ctx.db, tech, { id: test.id })
      submitLabTest(t.ctx.db, tech, { id: test.id })
      approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: test.id, comments: 'Approved for TEST REPORT' })
      return getLabTest(t.ctx.db, eng, test.id)
    }

    const loc2 = createLocation(t.ctx.db, tech, { projectId, name: 'SPOT 2' }).id
    const sample2 = createSample(t.ctx.db, tech, {
      projectId,
      locationId: loc2,
      sampleType: 'BULK',
      description: 'REDDISH BROWN SILTY SAND'
    }).id

    // Approve Atterberg (Cone + LS), Moisture, and Proctor on sampleId + Sieve + Atterberg on sample2
    createApprovedSoil('ATTERBERG_LIMITS', sampleId, {
      method: 'CONE_PENETROMETER',
      nonPlastic: false,
      pctPassing425Um: 47.9,
      mouldNo: '007',
      initialLengthMm: 140,
      finalLengthMm: 123.45,
      llTrials: [],
      plTrials: [
        { containerId: '008', containerMassG: 23.28, wetSoilPlusContainerG: 52.36, drySoilPlusContainerG: 46.78 },
        { containerId: 'OQ', containerMassG: 23.38, wetSoilPlusContainerG: 52.83, drySoilPlusContainerG: 47.21 }
      ],
      conePoints: [
        { readings: [{ initialDialMm: 0, finalDialMm: 15.35, containerId: 'C1', containerMassG: 4.2, wetSoilPlusContainerG: 14.43, drySoilPlusContainerG: 11.39 }] },
        { readings: [{ initialDialMm: 0, finalDialMm: 17.19, containerId: 'C2', containerMassG: 4.17, wetSoilPlusContainerG: 15.34, drySoilPlusContainerG: 11.92 }] },
        { readings: [{ initialDialMm: 0, finalDialMm: 21.04, containerId: 'C3', containerMassG: 3.15, wetSoilPlusContainerG: 16.73, drySoilPlusContainerG: 12.38 }] },
        { readings: [{ initialDialMm: 0, finalDialMm: 23.35, containerId: 'C4', containerMassG: 4.19, wetSoilPlusContainerG: 16.75, drySoilPlusContainerG: 12.63 }] }
      ]
    })
    createApprovedSoil('MOISTURE_CONTENT', sampleId, {
      trials: [
        { containerId: 'BT', containerMassG: 37.2, wetSoilPlusContainerG: 244.5, drySoilPlusContainerG: 216.0 },
        { containerId: 'BW', containerMassG: 36.2, wetSoilPlusContainerG: 225.7, drySoilPlusContainerG: 198.7 }
      ]
    })
    createApprovedSoil('PROCTOR', sampleId, {
      compactionEffort: 'MODIFIED',
      mouldVolumeCm3: 940.3,
      mouldMassG: 3455,
      specificGravityGs: 2.68,
      points: [
        { pointId: 'P1', wetSoilPlusMouldG: 5345, moistureMode: 'DIRECT', directMoisturePct: 19.9, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P2', wetSoilPlusMouldG: 5375, moistureMode: 'DIRECT', directMoisturePct: 20.9, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P3', wetSoilPlusMouldG: 5395, moistureMode: 'DIRECT', directMoisturePct: 21.85, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P4', wetSoilPlusMouldG: 5290, moistureMode: 'DIRECT', directMoisturePct: 22.98, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
      ]
    })
    createApprovedSoil('SIEVE_ANALYSIS', sample2, {
      totalDryMassG: 2340,
      panMassG: 5,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 75, massRetainedG: 0 },
        { sieveSizeMm: 63, massRetainedG: 0 },
        { sieveSizeMm: 50, massRetainedG: 0 },
        { sieveSizeMm: 37.5, massRetainedG: 0 },
        { sieveSizeMm: 28, massRetainedG: 0 },
        { sieveSizeMm: 19, massRetainedG: 86 },
        { sieveSizeMm: 9.5, massRetainedG: 124 },
        { sieveSizeMm: 6.3, massRetainedG: 119 },
        { sieveSizeMm: 4.75, massRetainedG: 98 },
        { sieveSizeMm: 2, massRetainedG: 329 },
        { sieveSizeMm: 1.18, massRetainedG: 180 },
        { sieveSizeMm: 0.6, massRetainedG: 119 },
        { sieveSizeMm: 0.425, massRetainedG: 46 },
        { sieveSizeMm: 0.3, massRetainedG: 49 },
        { sieveSizeMm: 0.15, massRetainedG: 73 },
        { sieveSizeMm: 0.075, massRetainedG: 38 }
      ]
    })

    // 1) Soil Summary TEST REPORT with custom certificate metadata
    const summaryReport = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'SOIL_SUMMARY',
      certificateNo: 'CERT/26/02/09',
      quantityReceived: '3 BAGS @ 10KG',
      sampler: 'CLIENT',
      testMethod: 'BS 1377: PART 2:2022'
    })
    const summaryBytes = readFileSync(resolveReportFile(t.ctx, eng, summaryReport.revisions[0].id).path)
    expect(summaryBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')
    const summaryText = extractPdfText(summaryBytes)
    expect(summaryText).toContain('TEST REPORT')
    expect(summaryText).toContain('PARTICLE SIZE DISTRIBUTION')
    expect(summaryText).toContain('ATTERBERG LIMITS')
    expect(summaryText).toContain('AASHTO T 19')
    expect(summaryText).toContain('USCS')
    expect(summaryText).toContain('CERT/26/02/09')
    expect(summaryText).toContain('3 BAGS @ 10KG')
    expect(summaryText).toContain('COMPACTION, CBR, PARTICLE DENSITY')
    expect(summaryText).toContain('Keys:')
    expect(summaryText).toContain('Laboratory Analyst')
    expect(summaryText).toContain('Quality Manager')
    expect(summaryText).toContain('**END OF TEST REPORT**')

    // 2) Consolidated Project Report also renders the updated Summary Sheet TEST REPORT
    const projectCert = await generateReport(t.ctx, dir, {
      projectId,
      reportKind: 'CONSOLIDATED_PROJECT',
      approvedOnly: false
    })
    const projectBytes = readFileSync(resolveReportFile(t.ctx, dir, projectCert.revisions[0].id).path)
    expect(projectBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')
    const projectText = extractPdfText(projectBytes)
    expect(projectText).toContain('TEST REPORT')
    expect(projectText).toContain('ADDITIONAL FIELD & MATERIAL TEST RESULTS')

    // 3) Individual Soil Lab Report renders as the updated Landscape Summary Sheet TEST REPORT
    const indivSoil = await generateReport(t.ctx, eng, {
      projectId,
      reportKind: 'INDIVIDUAL_LAB',
      targetId: labId
    })
    const indivBytes = readFileSync(resolveReportFile(t.ctx, eng, indivSoil.revisions[0].id).path)
    expect(indivBytes.toString('latin1')).toContain('/MediaBox [0 0 841.89 595.28]')
    expect(extractPdfText(indivBytes)).toContain('PARTICLE SIZE DISTRIBUTION')
  })
})
