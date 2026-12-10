import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { createLocation } from '../src/main/services/sitedata'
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
import { createSpecSet, getEngineeringAnalysisWorkspace } from '../src/main/services/engineeringAnalysis'
import type { SessionUser } from '../src/shared/types'

describe('Stage 5 Modules D & E — Concrete & Cement Analysis', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser
  let eng: SessionUser
  let tech: SessionUser
  let projectId: number
  let loc1Id: number
  let loc2Id: number
  let cubeSample7Id: number
  let cubeSample28Id: number
  let cubeSampleC30Id: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng_conc', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech_conc', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'Structural Civil Contractors' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Elevated Viaduct & Columns QC',
      clientId,
      location: 'Central Interchange',
      projectType: 'Concrete Quality Control',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    loc1Id = createLocation(t.ctx.db, tech, { projectId, name: 'Pier P1 Pile Cap' }).id
    loc2Id = createLocation(t.ctx.db, tech, { projectId, name: 'Deck Span S2' }).id

    cubeSample7Id = createSample(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      sampleType: 'CONCRETE_CUBE',
      description: 'Mix C25/30 Ready-Mix OPC'
    }).id
    cubeSample28Id = createSample(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      sampleType: 'CONCRETE_CUBE',
      description: 'Mix C25/30 Ready-Mix OPC'
    }).id
    cubeSampleC30Id = createSample(t.ctx.db, tech, {
      projectId,
      locationId: loc2Id,
      sampleType: 'CONCRETE_CUBE',
      description: 'Mix C30/37 Pump Mix'
    }).id
  })

  afterEach(() => t.cleanup())

  it('analyses concrete cubes across grades, curing ages, low-strength flags, rebound hammer separation, and cement readiness', () => {
    const concSpec = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Structural Concrete QC Spec',
      materialCategory: 'CONCRETE',
      standardCode: 'BS EN 206',
      editionYear: '2021'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: concSpec.id,
      materialCategory: 'CONCRETE',
      name: 'Min Average Strength (C25/30)',
      testTypeCode: 'CUBE_CRUSHING',
      parameterKey: 'averageStrengthMpa',
      minValue: 25,
      units: 'MPa'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: concSpec.id,
      materialCategory: 'CONCRETE',
      name: 'Min Rebound Index',
      testTypeCode: 'REBOUND_HAMMER',
      parameterKey: 'correctedReboundNumber',
      minValue: 30,
      units: 'R'
    })

    const cubeStd = listStandards(t.ctx.db, { testTypeCode: 'CUBE_CRUSHING' })[0]
    const rhStd = listFieldStandards(t.ctx.db, { testTypeCode: 'REBOUND_HAMMER' })[0]

    // Batch 1: C25/30 at 7 days (target at 7d: 17 MPa, strength ~20 MPa -> PASS)
    const b7 = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: cubeSample7Id,
      testTypeCode: 'CUBE_CRUSHING',
      standardEditionId: cubeStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: b7.id,
      rawInput: {
        concreteGrade: 'C25/30',
        targetStrengthMpa: 17,
        castingDate: '2026-04-01',
        testingDate: '2026-04-08',
        curingCondition: 'Water tank 20±2 °C',
        specimens: [
          { cubeId: 'C-7A', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8100, failureLoadKn: 450, failureMode: 'Satisfactory' }, // 20.0 MPa
          { cubeId: 'C-7B', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8150, failureLoadKn: 472.5, failureMode: 'Satisfactory' } // 21.0 MPa
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: b7.id })
    submitLabTest(t.ctx.db, tech, { id: b7.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: b7.id })

    // Batch 2: C25/30 at 28 days (3 cubes; one cube low strength 20 MPa < 25 MPa, >15% spread, abnormal failure)
    const b28 = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: cubeSample28Id,
      testTypeCode: 'CUBE_CRUSHING',
      standardEditionId: cubeStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: b28.id,
      rawInput: {
        concreteGrade: 'C25/30',
        targetStrengthMpa: 25,
        castingDate: '2026-04-01',
        testingDate: '2026-04-29',
        curingCondition: 'Water tank 20±2 °C',
        specimens: [
          { cubeId: 'C-28A', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8120, failureLoadKn: 675, failureMode: 'Satisfactory' }, // 30.0 MPa
          { cubeId: 'C-28B', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8140, failureLoadKn: 697.5, failureMode: 'Satisfactory' }, // 31.0 MPa
          { cubeId: 'C-28C', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 7900, failureLoadKn: 450, failureMode: 'Honeycombing / Edge Crack' } // 20.0 MPa
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: b28.id })
    submitLabTest(t.ctx.db, tech, { id: b28.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: b28.id })

    // Batch 3: C30/37 at 28 days (left DRAFT to verify approvedOnly filter)
    const b30 = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: cubeSampleC30Id,
      testTypeCode: 'CUBE_CRUSHING',
      standardEditionId: cubeStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: b30.id,
      rawInput: {
        concreteGrade: 'C30/37',
        targetStrengthMpa: 37,
        castingDate: '2026-04-02',
        testingDate: '2026-04-30',
        curingCondition: 'Water tank 20±2 °C',
        specimens: [
          { cubeId: 'D-28A', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8200, failureLoadKn: 900, failureMode: 'Satisfactory' } // 40.0 MPa
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: b30.id })

    // Rebound Hammer test on Pier P1 (approved, high scatter)
    const rh = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      testTypeCode: 'REBOUND_HAMMER',
      standardEditionId: rhStd.id
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: rh.id,
      rawInput: {
        concreteElementId: 'Pier P1 North Face',
        testLocationNote: '1.2 m above pile cap',
        hammerSerialNo: 'RH-4421',
        calibrationDate: '2026-02-01',
        orientation: 'HORIZONTAL',
        orientationCorrection: 0,
        readings: [26, 34, 36, 38, 40, 41, 42, 43, 44, 52]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: rh.id })
    submitFieldTest(t.ctx.db, tech, { id: rh.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: rh.id })

    const wsAll = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: false,
      specificationSetId: concSpec.id
    })

    const concCat = wsAll.categories.find((c) => c.category === 'CONCRETE')!
    const conc = concCat.concreteAnalysis!

    expect(conc.batches).toHaveLength(3)
    expect(conc.specimens).toHaveLength(6)
    expect(conc.gradeSummaries.map((g) => g.concreteGrade)).toEqual(['C25/30', 'C30/37'])

    // Strength development for C25/30 spans 7d -> 28d
    const c25Dev = conc.strengthDevelopment.find((s) => s.concreteGrade === 'C25/30')!
    expect(c25Dev.points.map((p) => p.ageDays)).toEqual([7, 28])
    expect(c25Dev.points[0].averageStrengthMpa).toBeCloseTo(20.5, 1)
    expect(c25Dev.points[1].averageStrengthMpa).toBeCloseTo(27.0, 1)

    // Low-strength & spread flags
    expect(conc.lowStrengthSpecimens).toHaveLength(1)
    expect(conc.lowStrengthSpecimens[0].cubeId).toBe('C-28C')
    expect(conc.lowStrengthSpecimens[0].lowStrengthReasons.length).toBeGreaterThanOrEqual(2)
    expect(concCat.flags.some((f) => f.code === 'CONCRETE_LOW_STRENGTH')).toBe(true)
    expect(concCat.flags.some((f) => f.code === 'CONCRETE_HIGH_SPREAD')).toBe(true)
    expect(conc.structuralAdequacyDisclaimer).toContain('do NOT automatically certify in-situ structural adequacy')

    // Rebound Hammer kept separate & passes min 30 R
    expect(conc.reboundHammerSummaries).toHaveLength(1)
    expect(conc.reboundHammerSummaries[0].specComplianceStatus).toBe('PASS')
    expect(conc.reboundHammerSummaries[0].highVariabilityFlag).toBe(true)

    // Cement readiness registered cleanly with 0 fake tests/metrics
    const cementCat = wsAll.categories.find((c) => c.category === 'CEMENT')!
    expect(cementCat.availability).toBe('AWAITING_TEST_MODULES')
    expect(cementCat.metrics).toHaveLength(0)
    expect(cementCat.cementReadiness?.supportedParameters).toHaveLength(7)

    // approvedOnly = true excludes draft C30/37 batch
    const wsApp = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: true,
      specificationSetId: concSpec.id
    })
    const concApp = wsApp.categories.find((c) => c.category === 'CONCRETE')!.concreteAnalysis!
    expect(concApp.batches).toHaveLength(2)
    expect(concApp.specimens).toHaveLength(5)
  })
})
