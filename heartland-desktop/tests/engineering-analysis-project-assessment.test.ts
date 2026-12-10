import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import {
  calculateFieldTest,
  createFieldTest,
  listFieldStandards,
  saveFieldMeasurements,
  submitFieldTest
} from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import { createSpecLimit } from '../src/main/services/analysis'
import {
  createSpecSet,
  getEngineeringAnalysisReportData,
  getEngineeringAnalysisWorkspace,
  saveAssessment,
  transitionAssessment
} from '../src/main/services/engineeringAnalysis'
import type { SessionUser } from '../src/shared/types'

describe('Stage 7 Site-Wide & Project-Wide Engineering Assessment + Report Payload', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser
  let eng: SessionUser
  let tech: SessionUser
  let projectId: number
  let loc1Id: number
  let loc2Id: number
  let loc3Id: number
  let s1Id: number
  let s2Id: number
  let sUntestedId: number
  let sConcAppId: number
  let sConcDraftId: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng_proj', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech_proj', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'Infrastructure Development Authority' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Corridor Express Highway & Structures',
      clientId,
      location: 'Northern Section',
      projectType: 'Road and Pavement',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    loc1Id = createLocation(t.ctx.db, tech, { projectId, name: 'Chainage 0+500' }).id
    loc2Id = createLocation(t.ctx.db, tech, { projectId, name: 'Bridge Pier B1' }).id
    loc3Id = createLocation(t.ctx.db, tech, { projectId, name: 'Quarry Stockpile' }).id

    createBorehole(t.ctx.db, tech, {
      projectId,
      locationId: loc2Id,
      reference: 'BH-01',
      depthM: 10,
      drillingMethod: 'Rotary',
      groundwaterDepthM: 2.8
    })
    createBorehole(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      reference: 'BH-02',
      depthM: 6,
      drillingMethod: 'Auger',
      groundwaterDepthM: null // MISSING_SITE_LOG gap
    })

    s1Id = createSample(t.ctx.db, tech, { projectId, locationId: loc1Id, sampleType: 'BULK' }).id
    s2Id = createSample(t.ctx.db, tech, { projectId, locationId: loc2Id, sampleType: 'BULK' }).id
    sUntestedId = createSample(t.ctx.db, tech, { projectId, locationId: loc3Id, sampleType: 'BULK', description: 'Untested stockpile' }).id
    sConcAppId = createSample(t.ctx.db, tech, { projectId, locationId: loc2Id, sampleType: 'CONCRETE_CUBE' }).id
    sConcDraftId = createSample(t.ctx.db, tech, { projectId, locationId: loc2Id, sampleType: 'CONCRETE_CUBE' }).id
  })

  afterEach(() => t.cleanup())

  it('synthesizes cross-location matrix, variations, unsuitable flags, investigation gaps, and report-ready payload', () => {
    const specSet = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Corridor Master Spec',
      materialCategory: 'GENERAL',
      standardCode: 'PROJECT',
      editionYear: '2026'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: specSet.id,
      name: 'Min Subgrade CBR',
      testTypeCode: 'CBR',
      parameterKey: 'reportedCbrPct',
      minValue: 10,
      units: '%'
    })

    const cbrStd = listStandards(t.ctx.db, { testTypeCode: 'CBR' }).find((s) => s.standardCode === 'BS 1377-4')!
    const cubeStd = listStandards(t.ctx.db, { testTypeCode: 'CUBE_CRUSHING' })[0]
    const fdtStd = listFieldStandards(t.ctx.db, { testTypeCode: 'FDT' })[0]

    // CBR 1 at loc1: ~4% (soaked, poor subgrade + < 10% spec FAIL)
    const cbr1 = createLabTest(t.ctx.db, tech, { projectId, sampleId: s1Id, testTypeCode: 'CBR', standardEditionId: cbrStd.id })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cbr1.id,
      rawInput: {
        mode: 'SINGLE',
        specimenId: 'CBR-1',
        loadUnit: 'kN',
        soaked: true,
        soakingHours: 96,
        swellPct: 0.4,
        applyConcavityCorrection: false,
        zeroOffsetMm: 0,
        readings: [
          { penetrationMm: 0, load: 0 },
          { penetrationMm: 2.5, load: 0.53 }, // ~4.0%
          { penetrationMm: 5.0, load: 0.72 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cbr1.id })
    submitLabTest(t.ctx.db, tech, { id: cbr1.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: cbr1.id })

    // CBR 2 at loc2: ~32% (soaked, PASS; wide spatial spread vs loc1)
    const cbr2 = createLabTest(t.ctx.db, tech, { projectId, sampleId: s2Id, testTypeCode: 'CBR', standardEditionId: cbrStd.id })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cbr2.id,
      rawInput: {
        mode: 'SINGLE',
        specimenId: 'CBR-2',
        loadUnit: 'kN',
        soaked: true,
        soakingHours: 96,
        swellPct: 0.2,
        applyConcavityCorrection: false,
        zeroOffsetMm: 0,
        readings: [
          { penetrationMm: 0, load: 0 },
          { penetrationMm: 2.5, load: 4.22 }, // ~32%
          { penetrationMm: 5.0, load: 6.1 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cbr2.id })
    submitLabTest(t.ctx.db, tech, { id: cbr2.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: cbr2.id })

    // FDT at loc1 with missing MDD -> MISSING_COMPANION_TEST gap
    const fdt = createFieldTest(t.ctx.db, tech, { projectId, locationId: loc1Id, testTypeCode: 'FDT', standardEditionId: fdtStd.id })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: fdt.id,
      rawInput: {
        structureLayer: 'Subgrade',
        sandBulkDensityMgM3: 1.45,
        coneCorrectionMassG: 350,
        initialSandPlusCylinderMassG: 6000,
        finalSandPlusCylinderMassG: 3600,
        wetExcavatedSoilMassG: 3100,
        moistureMode: 'DIRECT',
        directMoisturePct: 12,
        containerMassG: null,
        wetSoilPlusContainerG: null,
        drySoilPlusContainerG: null,
        mddMgM3: null
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: fdt.id })
    submitFieldTest(t.ctx.db, tech, { id: fdt.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: fdt.id })

    // Approved Concrete batch at loc2 with one low-strength specimen
    const cApp = createLabTest(t.ctx.db, tech, { projectId, sampleId: sConcAppId, testTypeCode: 'CUBE_CRUSHING', standardEditionId: cubeStd.id })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cApp.id,
      rawInput: {
        concreteGrade: 'C25/30',
        targetStrengthMpa: 25,
        castingDate: '2026-05-01',
        testingDate: '2026-05-29',
        curingCondition: 'Water tank',
        specimens: [
          { cubeId: 'A1', lengthMm: 150, widthMm: 150, heightMm: 150, failureLoadKn: 630, failureMode: 'Satisfactory' }, // 28 MPa
          { cubeId: 'A2', lengthMm: 150, widthMm: 150, heightMm: 150, failureLoadKn: 450, failureMode: 'Satisfactory' } // 20 MPa (< 25 MPa)
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cApp.id })
    submitLabTest(t.ctx.db, tech, { id: cApp.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: cApp.id })

    // Draft Concrete batch at loc2 -> UNAPPROVED_QA gap when approvedOnly = false
    const cDraft = createLabTest(t.ctx.db, tech, { projectId, sampleId: sConcDraftId, testTypeCode: 'CUBE_CRUSHING', standardEditionId: cubeStd.id })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cDraft.id,
      rawInput: {
        concreteGrade: 'C25/30',
        targetStrengthMpa: 25,
        castingDate: '2026-05-02',
        testingDate: '2026-05-30',
        curingCondition: 'Water tank',
        specimens: [{ cubeId: 'B1', lengthMm: 150, widthMm: 150, heightMm: 150, failureLoadKn: 650, failureMode: 'Satisfactory' }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cDraft.id })

    // Record & approve a Project-Wide Engineering Assessment
    const saved = saveAssessment(t.ctx.db, eng, {
      projectId,
      scope: 'PROJECT_WIDE',
      materialCategory: 'PROJECT_WIDE',
      specificationSetId: specSet.id,
      title: 'Corridor Project-Wide Assessment',
      observations: 'Wide variation in subgrade CBR between Chainage 0+500 and Bridge Pier B1.',
      findings: 'Chainage 0+500 requires capping/stabilisation; Concrete Cube A2 below target.',
      recommendations: 'Conduct follow-up CBR / DCP along Chainage 0+500 and verify concrete placement.',
      unsuitableMaterialsNote: 'CBR-1 (4%) and Cube A2 (20 MPa).'
    })
    transitionAssessment(t.ctx.db, eng, { id: saved.id, action: 'SUBMITTED' })
    transitionAssessment(t.ctx.db, dir, { id: saved.id, action: 'APPROVED' })

    const ws = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: false,
      specificationSetId: specSet.id
    })
    const pa = ws.projectAssessment

    // 1. Location comparison across all 3 locations
    expect(pa.locationMatrix).toHaveLength(3)
    const loc1 = pa.locationMatrix.find((l) => l.locationName === 'Chainage 0+500')!
    const loc2 = pa.locationMatrix.find((l) => l.locationName === 'Bridge Pier B1')!
    expect(loc1.attentionLevel).toBe('ATTENTION_REQUIRED')
    expect(loc1.failCount).toBe(1) // CBR < 10%
    expect(loc2.shallowestGroundwaterM).toBe(2.8)
    expect(loc2.concreteLowStrengthCount).toBe(1)
    expect(loc2.attentionLevel).toBe('ATTENTION_REQUIRED')

    // 2. Spatial variation in CBR >= 30%
    const cbrVar = pa.propertyVariations.find((v) => v.id === 'var:cbr')!
    expect(cbrVar.sampleCount).toBe(2)
    expect(cbrVar.highVariationFlag).toBe(true)
    expect(cbrVar.minLocation).toBe('Chainage 0+500')
    expect(cbrVar.maxLocation).toBe('Bridge Pier B1')

    // 3. Unsuitable materials
    expect(pa.unsuitableMaterials.some((u) => u.id.includes('cbr-poor'))).toBe(true)
    expect(pa.unsuitableMaterials.some((u) => u.id.includes('conc-low'))).toBe(true)

    // 4. Investigation gaps (untested stockpile, FDT missing MDD, unapproved draft test, BH-02 unrecorded GW)
    expect(pa.investigationGaps.some((g) => g.category === 'UNTESTED_SAMPLE' && g.reference === `SMP-${String(sUntestedId).padStart(4, '0')}` || g.id === `gap:untested-sample:${sUntestedId}`)).toBe(true)
    expect(pa.investigationGaps.some((g) => g.category === 'MISSING_COMPANION_TEST')).toBe(true)
    expect(pa.investigationGaps.some((g) => g.category === 'UNAPPROVED_QA')).toBe(true)
    expect(pa.investigationGaps.some((g) => g.category === 'MISSING_SITE_LOG' && g.reference === 'BH-02')).toBe(true)

    // 5. Preliminary observations & non-certification disclaimer
    expect(pa.preliminaryObservations.some((o) => o.includes('Shallowest recorded groundwater depth is 2.8 m'))).toBe(true)
    expect(pa.nonCertificationDisclaimer).toContain('do NOT constitute final engineering certification')

    // 6. Future Report-Generation Compatibility Payload
    const rptPayload = getEngineeringAnalysisReportData(t.ctx.db, eng, {
      projectId,
      approvedOnly: true,
      specificationSetId: specSet.id
    })
    expect(rptPayload.projectReference).toBe(ws.projectReference)
    expect(rptPayload.materialSummaries.length).toBeGreaterThanOrEqual(5)
    expect(rptPayload.selectedAssessment?.status).toBe('APPROVED')
    expect(rptPayload.selectedAssessment?.approvedByName).toBe(dir.fullName)
    expect(rptPayload.selectedAssessment?.reviews?.some((r) => r.action === 'APPROVED')).toBe(true)
  })
})
