import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject, setProjectArchived } from '../src/main/services/projects'
import { createSample, setSampleStatus } from '../src/main/services/samples'
import {
  calculateLabTest,
  createLabTest,
  deleteLabTest,
  getLabTest,
  listLabTests,
  listStandards,
  saveLabMeasurements,
  submitLabTest
} from '../src/main/services/labTests'
import { createLocation } from '../src/main/services/sitedata'
import { createFieldTest, deleteFieldTest, listFieldStandards } from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import type { SessionUser } from '../src/shared/types'

let t: ReturnType<typeof makeCtx>
let dir: SessionUser, eng: SessionUser, tech: SessionUser, outsider: SessionUser
let projectId: number, sampleId: number

beforeEach(async () => {
  t = makeCtx()
  dir = await seedDirector(t.ctx)
  eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
  tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
  outsider = await seedUser(t.ctx, dir, 'tech2', 'TECHNICIAN')
  const clientId = createClient(t.ctx.db, dir, { name: 'Alpha Civil' }).id
  projectId = createProject(t.ctx.db, dir, {
    name: 'Road Subgrade Lab',
    clientId,
    location: 'KM 12',
    projectType: 'Road and Pavement',
    assignments: [
      { userId: eng.id, role: 'ENGINEER' },
      { userId: tech.id, role: 'TECHNICIAN' }
    ]
  }).id
  sampleId = createSample(t.ctx.db, tech, { projectId, sampleType: 'BULK' }).id
})
afterEach(() => t.cleanup())

describe('standards registry and seeding', () => {
  it('seeds verified standards for all 8 implemented lab tests', () => {
    const all = listStandards(t.ctx.db)
    expect(all.length).toBeGreaterThanOrEqual(17)
    expect(listStandards(t.ctx.db, { testTypeCode: 'CBR' }).map((s) => s.standardCode).sort()).toEqual([
      'ASTM D1883',
      'BS 1377-2',
      'BS 1377-4'
    ])
    const impl = t.ctx.db.prepare("SELECT code FROM test_types WHERE category = 'LABORATORY' AND is_implemented = 1").all() as {
      code: string
    }[]
    expect(impl).toHaveLength(25)
  })
})

describe('laboratory test lifecycle and traceability', () => {
  const stdId = (type: 'MOISTURE_CONTENT' | 'CBR') => listStandards(t.ctx.db, { testTypeCode: type })[0].id

  it('creates a test, auto-numbers reference, transitions sample to IN_TESTING, and enforces project scoping', () => {
    const created = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: stdId('MOISTURE_CONTENT'),
      testDate: '2026-03-10'
    })
    expect(created.testReference).toBe('LT-0001')
    expect(created.status).toBe('DRAFT')

    const sRow = t.ctx.db.prepare('SELECT status FROM samples WHERE id = ?').get(sampleId) as { status: string }
    expect(sRow.status).toBe('IN_TESTING')

    expect(listLabTests(t.ctx.db, tech)).toHaveLength(1)
    expect(listLabTests(t.ctx.db, outsider)).toHaveLength(0)
    expect(() => getLabTest(t.ctx.db, outsider, created.id)).toThrow(/access/)
    expect(() => createLabTest(t.ctx.db, eng, { projectId, sampleId, testTypeCode: 'MOISTURE_CONTENT', standardEditionId: stdId('MOISTURE_CONTENT') })).toThrow(/permission/)
  })

  it('prevents cross-project sample linkage at service and database levels and rejects disposed samples', () => {
    const cId = createClient(t.ctx.db, dir, { name: 'Beta' }).id
    const p2 = createProject(t.ctx.db, dir, { name: 'Other', clientId: cId, location: 'Site B', projectType: 'Earthworks' }).id
    const s2 = createSample(t.ctx.db, dir, { projectId: p2, sampleType: 'BULK' }).id
    const sid = stdId('MOISTURE_CONTENT')

    expect(() =>
      createLabTest(t.ctx.db, tech, { projectId, sampleId: s2, testTypeCode: 'MOISTURE_CONTENT', standardEditionId: sid })
    ).toThrow(/does not belong/)

    expect(() =>
      t.ctx.db
        .prepare(
          "INSERT INTO laboratory_tests (project_id, sample_id, test_type_code, standard_edition_id, test_reference) VALUES (?,?, 'MOISTURE_CONTENT', ?, 'X1')"
        )
        .run(projectId, s2, sid)
    ).toThrow(/FOREIGN KEY/)

    setSampleStatus(t.ctx.db, tech, { id: sampleId, status: 'DISPOSED', reason: 'discarded' })
    expect(() =>
      createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'MOISTURE_CONTENT', standardEditionId: sid })
    ).toThrow(/disposed/)
  })

  it('preserves raw measurement revisions and calculation run history without overwriting', () => {
    const test = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: stdId('MOISTURE_CONTENT')
    })

    saveLabMeasurements(t.ctx.db, tech, {
      id: test.id,
      rawInput: { trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 130, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: test.id })

    // Second revision & calculation run
    saveLabMeasurements(t.ctx.db, tech, {
      id: test.id,
      rawInput: { trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }] }
    })
    // Attempting to submit while measurements are newer than the last calculation must fail
    expect(() => submitLabTest(t.ctx.db, tech, { id: test.id })).toThrow(/Recalculate/)

    const updated = calculateLabTest(t.ctx.db, tech, { id: test.id })
    expect(updated.measurements).toHaveLength(2)
    expect(updated.measurements.map((m) => m.revisionNo)).toEqual([2, 1])
    expect(updated.resultsHistory).toHaveLength(2)
    expect(updated.resultsHistory[0].runNo).toBe(2)
    expect(updated.resultsHistory[0].isCurrent).toBe(true)
    expect(updated.resultsHistory[1].runNo).toBe(1)
    expect(updated.resultsHistory[1].isCurrent).toBe(false)
    expect((updated.resultsHistory[1].results as { averageMoisturePct: number }).averageMoisturePct).toBe(10)
    expect((updated.resultsHistory[0].results as { averageMoisturePct: number }).averageMoisturePct).toBe(20)
  })

  it('blocks submission on calculation errors, allows submission once valid, and locks measurements after submit', () => {
    const test = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: stdId('MOISTURE_CONTENT')
    })
    expect(() => submitLabTest(t.ctx.db, tech, { id: test.id })).toThrow(/measurements/)

    saveLabMeasurements(t.ctx.db, tech, {
      id: test.id,
      rawInput: { trials: [{ containerId: 'Bad', containerMassG: 20, wetSoilPlusContainerG: 30, drySoilPlusContainerG: 35 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: test.id })
    expect(() => submitLabTest(t.ctx.db, tech, { id: test.id })).toThrow(/validation errors/)

    saveLabMeasurements(t.ctx.db, tech, {
      id: test.id,
      rawInput: { trials: [{ containerId: 'Good', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: test.id })
    const submitted = submitLabTest(t.ctx.db, tech, { id: test.id })
    expect(submitted.status).toBe('SUBMITTED')

    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: test.id,
        rawInput: { trials: [{ containerId: 'Edit', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }] }
      })
    ).toThrow(/SUBMITTED/)
  })

  it('blocks mutations on archived projects', () => {
    const test = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'CBR',
      standardEditionId: stdId('CBR')
    })
    setProjectArchived(t.ctx.db, dir, { id: projectId, archived: true, reason: 'done' })
    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: test.id,
        rawInput: {
          specimenId: 'S1',
          loadUnit: 'kN',
          soaked: true,
          soakingHours: 96,
          swellPct: 0,
          applyConcavityCorrection: false,
          zeroOffsetMm: 0,
          readings: [{ penetrationMm: 0, load: 0 }, { penetrationMm: 5, load: 2 }]
        }
      })
    ).toThrow(/archived/)
  })
})

describe('migration from Phase 2 database', () => {
  it('upgrades a v2 database cleanly and seeds standards', () => {
    const file = join(t.ctx.dataDir, 'v2.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    old.exec(migrations[0].sql)
    old.exec(migrations[1].sql)
    old.exec('PRAGMA user_version = 2')
    expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
    expect(
      old.prepare("SELECT name FROM sqlite_master WHERE name IN ('standards','standard_editions','laboratory_tests','test_measurements','test_results')").all()
    ).toHaveLength(5)
    expect((old.prepare('SELECT COUNT(*) c FROM standard_editions').get() as { c: number }).c).toBeGreaterThanOrEqual(10)
    old.close()
  })
})

describe('multi-position trial pits and safe test deletion', () => {
  it('supports multiple Particle Size Distribution (SIEVE_ANALYSIS) tests across different trial pits and depths', () => {
    const sieveStd = listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    const pits = [
      { name: 'TP-01', depthFromM: 0.5, depthToM: 1.5, panMassG: 120 },
      { name: 'TP-02', depthFromM: 1.0, depthToM: 2.0, panMassG: 180 },
      { name: 'TP-03', depthFromM: 0.0, depthToM: 1.0, panMassG: 95 }
    ]

    for (const pit of pits) {
      const loc = createLocation(t.ctx.db, dir, { projectId, name: pit.name })
      const smp = createSample(t.ctx.db, tech, {
        projectId,
        locationId: loc.id,
        sampleType: 'DISTURBED',
        depthFromM: pit.depthFromM,
        depthToM: pit.depthToM
      })
      const test = createLabTest(t.ctx.db, tech, {
        projectId,
        sampleId: smp.id,
        testTypeCode: 'SIEVE_ANALYSIS',
        standardEditionId: sieveStd
      })
      saveLabMeasurements(t.ctx.db, tech, {
        id: test.id,
        rawInput: {
          totalDryMassG: 500,
          washingUsed: false,
          panMassG: pit.panMassG,
          sieves: [
            { sieveSizeMm: 4.75, massRetainedG: 150 },
            { sieveSizeMm: 0.075, massRetainedG: 500 - 150 - pit.panMassG }
          ]
        }
      })
      calculateLabTest(t.ctx.db, tech, { id: test.id })
    }

    const allSieve = listLabTests(t.ctx.db, tech, { projectId, testTypeCode: 'SIEVE_ANALYSIS' })
    expect(allSieve).toHaveLength(3)
    expect(allSieve.map((r) => r.locationName).sort()).toEqual(['TP-01', 'TP-02', 'TP-03'])

    const tp2 = listLabTests(t.ctx.db, tech, { projectId, search: 'TP-02' })
    expect(tp2).toHaveLength(1)
    expect(tp2[0].depthFromM).toBe(1.0)
    expect(tp2[0].depthToM).toBe(2.0)
  })

  it('deletes mistaken draft tests cleanly with audit logging and blocks deletion once approved', () => {
    const mcStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    const draftLab = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: mcStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: draftLab.id,
      rawInput: { trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 125, drySoilPlusContainerG: 115 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: draftLab.id })

    const delRes = deleteLabTest(t.ctx.db, tech, { id: draftLab.id, reason: 'Duplicate entry added by mistake' })
    expect(delRes.deleted).toBe(true)
    expect(() => getLabTest(t.ctx.db, tech, draftLab.id)).toThrow(/not found/i)

    const delAudit = t.ctx.db
      .prepare("SELECT action, entity_id FROM audit_logs WHERE action = 'LAB_TEST_DELETED' AND entity_id = ?")
      .get(String(draftLab.id)) as { action: string; entity_id: string } | undefined
    expect(delAudit?.action).toBe('LAB_TEST_DELETED')

    // Approved tests must not be deleted
    const approvedLab = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: mcStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: approvedLab.id,
      rawInput: { trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 125, drySoilPlusContainerG: 115 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: approvedLab.id })
    submitLabTest(t.ctx.db, tech, { id: approvedLab.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: approvedLab.id, comments: 'Verified' })
    expect(() => deleteLabTest(t.ctx.db, dir, { id: approvedLab.id, reason: 'test' })).toThrow(/Approved/i)

    // Mistaken draft field test can be deleted safely
    const loc = createLocation(t.ctx.db, dir, { projectId, name: 'TP-ERR' })
    const fdtStd = listFieldStandards(t.ctx.db, { testTypeCode: 'FDT' })[0].id
    const draftField = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: loc.id,
      testTypeCode: 'FDT',
      standardEditionId: fdtStd
    })
    expect(deleteFieldTest(t.ctx.db, tech, { id: draftField.id, reason: 'Added wrong test type' }).deleted).toBe(true)
  })
})

describe('Sieve-to-Atterberg 425 µm passing linkage', () => {
  it('links % passing 0.425 mm from SIEVE_ANALYSIS for matching sample or trial pit+depth without leaking across pits', () => {
    const sieveStd = listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    const attStd = listStandards(t.ctx.db, { testTypeCode: 'ATTERBERG_LIMITS' })[0].id

    const tp1 = createLocation(t.ctx.db, dir, { projectId, name: 'TP-LINK-1' })
    const tp2 = createLocation(t.ctx.db, dir, { projectId, name: 'TP-LINK-2' })

    const s1 = createSample(t.ctx.db, tech, {
      projectId,
      locationId: tp1.id,
      sampleType: 'DISTURBED',
      depthFromM: 0.5,
      depthToM: 1.5
    })
    const s1Companion = createSample(t.ctx.db, tech, {
      projectId,
      locationId: tp1.id,
      sampleType: 'DISTURBED',
      depthFromM: 0.5,
      depthToM: 1.5
    })
    const s2OtherPit = createSample(t.ctx.db, tech, {
      projectId,
      locationId: tp2.id,
      sampleType: 'DISTURBED',
      depthFromM: 0.5,
      depthToM: 1.5
    })

    // Sieve on TP-LINK-1 with exact 2-decimal 46.53% passing 0.425 mm (534.7 retained out of 1000g)
    const sieve1 = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s1.id,
      testTypeCode: 'SIEVE_ANALYSIS',
      standardEditionId: sieveStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieve1.id,
      rawInput: {
        totalDryMassG: 1000,
        washingUsed: false,
        panMassG: 465.3,
        sieves: [
          { sieveSizeMm: 2.0, massRetainedG: 200 },
          { sieveSizeMm: 0.425, massRetainedG: 334.7 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: sieve1.id })

    // 1. Exact sample match preserves exact calculated % passing without 1-decimal truncation
    const attSameSample = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s1.id,
      testTypeCode: 'ATTERBERG_LIMITS',
      standardEditionId: attStd
    })
    expect(attSameSample.linkedSievePassing425?.matchBasis).toBe('SAMPLE')
    expect(attSameSample.linkedSievePassing425?.pctPassing425Um).toBe(46.53)

    // 2. Separate sample from same trial pit + same depth
    const attSamePoint = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s1Companion.id,
      testTypeCode: 'ATTERBERG_LIMITS',
      standardEditionId: attStd
    })
    expect(attSamePoint.linkedSievePassing425?.matchBasis).toBe('LOCATION_DEPTH')
    expect(attSamePoint.linkedSievePassing425?.pctPassing425Um).toBe(46.53)

    // 3. Different trial pit (TP-LINK-2) does NOT inherit TP-LINK-1, and resolves from raw Sieve measurements even before Calculate is run
    const attOtherPit = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s2OtherPit.id,
      testTypeCode: 'ATTERBERG_LIMITS',
      standardEditionId: attStd
    })
    expect(attOtherPit.linkedSievePassing425).toBeNull()

    const sieve2RawOnly = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s2OtherPit.id,
      testTypeCode: 'SIEVE_ANALYSIS',
      standardEditionId: sieveStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieve2RawOnly.id,
      rawInput: {
        totalDryMassG: 500,
        washingUsed: false,
        panMassG: 192.4,
        sieves: [
          { sieveSizeMm: 2.0, massRetainedG: 150 },
          { sieveSizeMm: 0.425, massRetainedG: 157.6 }
        ]
      }
    })
    const attFromRaw = getLabTest(t.ctx.db, tech, attOtherPit.id)
    expect(attFromRaw.linkedSievePassing425?.pctPassing425Um).toBe(38.48)

    // 4. Editing % passing 425 µm in Atterberg overrides the calculated Plastic Modulus & Shrinkage Product
    saveLabMeasurements(t.ctx.db, tech, {
      id: attSameSample.id,
      rawInput: {
        method: 'CASAGRANDE',
        nonPlastic: false,
        llTrials: [
          { containerId: 'L1', blows: 16, containerMassG: 10, wetSoilPlusContainerG: 32, drySoilPlusContainerG: 26 },
          { containerId: 'L2', blows: 25, containerMassG: 10, wetSoilPlusContainerG: 30, drySoilPlusContainerG: 25 },
          { containerId: 'L3', blows: 36, containerMassG: 10, wetSoilPlusContainerG: 29, drySoilPlusContainerG: 24.5 }
        ],
        plTrials: [{ containerId: 'P1', containerMassG: 10, wetSoilPlusContainerG: 24, drySoilPlusContainerG: 22 }],
        pctPassing425Um: 52.5,
        mouldNo: 'M1',
        initialLengthMm: 140,
        finalLengthMm: 130
      }
    })
    const calculated = calculateLabTest(t.ctx.db, tech, { id: attSameSample.id })
    const res = calculated.resultsHistory[0].results as { pctPassing425Um: number | null; plasticModulus: number | null }
    expect(res.pctPassing425Um).toBe(52.5)
    expect(res.plasticModulus).not.toBeNull()
  })

  it('saves Cone Penetrometer and Non-Plastic Atterberg tests without requiring Casagrande blow counts', () => {
    const attStd = listStandards(t.ctx.db, { testTypeCode: 'ATTERBERG_LIMITS' })[0].id
    const attCone = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'ATTERBERG_LIMITS',
      standardEditionId: attStd
    })

    // Simulate Cone Penetrometer test even when zeroed default Casagrande rows are present or omitted
    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: attCone.id,
        rawInput: {
          method: 'CONE_PENETROMETER',
          nonPlastic: false,
          llTrials: [
            { containerId: 'LL1', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
            { containerId: 'LL2', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
          ],
          plTrials: [
            { containerId: '001', containerMassG: 22.14, wetSoilPlusContainerG: 39.95, drySoilPlusContainerG: 35.1 }
          ],
          conePoints: [
            { readings: [{ initialDialMm: 0, finalDialMm: 15.25, containerId: 'A1', containerMassG: 4.16, wetSoilPlusContainerG: 14.9, drySoilPlusContainerG: 11.5 }] },
            { readings: [{ initialDialMm: 0, finalDialMm: 17.0, containerId: 'B1', containerMassG: 4.16, wetSoilPlusContainerG: 12.85, drySoilPlusContainerG: 9.96 }] },
            { readings: [{ initialDialMm: 0, finalDialMm: 21.02, containerId: 'C1', containerMassG: 4.17, wetSoilPlusContainerG: 16.98, drySoilPlusContainerG: 12.31 }] },
            { readings: [{ initialDialMm: 0, finalDialMm: 21.31, containerId: 'D1', containerMassG: 4.19, wetSoilPlusContainerG: 17.28, drySoilPlusContainerG: 12.37 }] }
          ],
          pctPassing425Um: 46.5,
          mouldNo: 'RS',
          initialLengthMm: 140,
          finalLengthMm: 126.5
        }
      })
    ).not.toThrow()

    const calcCone = calculateLabTest(t.ctx.db, tech, { id: attCone.id })
    expect(calcCone.resultsHistory).toHaveLength(1)

    // Non-plastic soil also saves cleanly with blows: 0
    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: attCone.id,
        rawInput: {
          method: 'CASAGRANDE',
          nonPlastic: true,
          llTrials: [{ containerId: 'LL1', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }],
          plTrials: [{ containerId: '001', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }],
          pctPassing425Um: 46.5,
          mouldNo: 'RS',
          initialLengthMm: 140,
          finalLengthMm: 140
        }
      })
    ).not.toThrow()

    // Casagrande with entered moisture masses and blows < 1 still validates blow count
    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: attCone.id,
        rawInput: {
          method: 'CASAGRANDE',
          nonPlastic: false,
          llTrials: [{ containerId: 'LL1', blows: 0, containerMassG: 10, wetSoilPlusContainerG: 30, drySoilPlusContainerG: 25 }],
          plTrials: [{ containerId: 'P1', containerMassG: 10, wetSoilPlusContainerG: 24, drySoilPlusContainerG: 22 }],
          pctPassing425Um: 46.5,
          mouldNo: '',
          initialLengthMm: 140,
          finalLengthMm: null
        }
      })
    ).toThrow(/Blow count must be at least 1/)
  })

  it('auto-links Proctor Compaction MDD and OMC into CBR tests for the same sample or test position', () => {
    const proctorStd = listStandards(t.ctx.db, { testTypeCode: 'PROCTOR' })[0].id
    const cbrStd = listStandards(t.ctx.db, { testTypeCode: 'CBR' })[0].id

    const loc1 = createLocation(t.ctx.db, tech, { projectId, name: 'TP-CBR-1' }).id
    const loc2 = createLocation(t.ctx.db, tech, { projectId, name: 'TP-CBR-2' }).id

    const s1 = createSample(t.ctx.db, tech, { projectId, locationId: loc1, depthFromM: 0.5, depthToM: 1.5, sampleType: 'BULK' }).id
    const s1Companion = createSample(t.ctx.db, tech, { projectId, locationId: loc1, depthFromM: 0.5, depthToM: 1.5, sampleType: 'BULK' }).id
    const s2OtherPit = createSample(t.ctx.db, tech, { projectId, locationId: loc2, depthFromM: 0.5, depthToM: 1.5, sampleType: 'BULK' }).id

    const proctor1 = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s1,
      testTypeCode: 'PROCTOR',
      standardEditionId: proctorStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: proctor1.id,
      rawInput: {
        compactionEffort: 'MODIFIED',
        mouldVolumeCm3: 1000,
        mouldMassG: 4000,
        specificGravityGs: 2.7,
        points: [
          { pointId: 'P1', wetSoilPlusMouldG: 5914, moistureMode: 'DIRECT', directMoisturePct: 10, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: 'P2', wetSoilPlusMouldG: 6083.2, moistureMode: 'DIRECT', directMoisturePct: 12, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: 'P3', wetSoilPlusMouldG: 6166, moistureMode: 'DIRECT', directMoisturePct: 14, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: 'P4', wetSoilPlusMouldG: 6157.6, moistureMode: 'DIRECT', directMoisturePct: 16, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: 'P5', wetSoilPlusMouldG: 6053.2, moistureMode: 'DIRECT', directMoisturePct: 18, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: proctor1.id })

    // 1. Same sample inherits calculated MDD & OMC
    const cbrSameSample = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s1,
      testTypeCode: 'CBR',
      standardEditionId: cbrStd
    })
    expect(cbrSameSample.linkedProctor?.matchBasis).toBe('SAMPLE')
    expect(cbrSameSample.linkedProctor?.mddKgM3).toBe(1900)
    expect(cbrSameSample.linkedProctor?.omcPct).toBe(14)

    // 2. Separate sample at same trial pit & depth also resolves linked Proctor
    const cbrSamePoint = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s1Companion,
      testTypeCode: 'CBR',
      standardEditionId: cbrStd
    })
    expect(cbrSamePoint.linkedProctor?.matchBasis).toBe('LOCATION_DEPTH')
    expect(cbrSamePoint.linkedProctor?.mddKgM3).toBe(1900)
    expect(cbrSamePoint.linkedProctor?.omcPct).toBe(14)

    // 3. Different trial pit starts unlinked until a Proctor exists on TP-CBR-2 (resolves from raw Proctor measurements even before Calculate)
    const cbrOtherPit = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s2OtherPit,
      testTypeCode: 'CBR',
      standardEditionId: cbrStd
    })
    expect(cbrOtherPit.linkedProctor).toBeNull()

    const proctor2RawOnly = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: s2OtherPit,
      testTypeCode: 'PROCTOR',
      standardEditionId: proctorStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: proctor2RawOnly.id,
      rawInput: {
        compactionEffort: 'STANDARD',
        mouldVolumeCm3: 2086.8,
        mouldMassG: 5390.0,
        specificGravityGs: null,
        points: [
          { pointId: '1', waterAddedMl: 683, containerId: 'M', wetSoilPlusMouldG: 9195.0, moistureMode: 'OVEN_DRY', directMoisturePct: null, containerMassG: 42.9, wetSoilPlusContainerG: 186.5, drySoilPlusContainerG: 171.0 },
          { pointId: '2', waterAddedMl: 783, containerId: 'C18', wetSoilPlusMouldG: 9640.0, moistureMode: 'OVEN_DRY', directMoisturePct: null, containerMassG: 43.5, wetSoilPlusContainerG: 278.0, drySoilPlusContainerG: 245.4 },
          { pointId: '3', waterAddedMl: 883, containerId: 'AF', wetSoilPlusMouldG: 9775.0, moistureMode: 'OVEN_DRY', directMoisturePct: null, containerMassG: 51.3, wetSoilPlusContainerG: 387.0, drySoilPlusContainerG: 336.7 },
          { pointId: '4', waterAddedMl: 983, containerId: 'TP', wetSoilPlusMouldG: 9735.0, moistureMode: 'OVEN_DRY', directMoisturePct: null, containerMassG: 46.3, wetSoilPlusContainerG: 472.0, drySoilPlusContainerG: 403.9 },
          { pointId: '5', waterAddedMl: 1083, containerId: 'TLC', wetSoilPlusMouldG: 9560.0, moistureMode: 'OVEN_DRY', directMoisturePct: null, containerMassG: 47.7, wetSoilPlusContainerG: 584.7, drySoilPlusContainerG: 495.4 }
        ]
      }
    })
    const cbrFromRaw = getLabTest(t.ctx.db, tech, cbrOtherPit.id)
    expect(cbrFromRaw.linkedProctor?.mddKgM3).toBeGreaterThanOrEqual(1786.5)
    expect(cbrFromRaw.linkedProctor?.omcPct).toBeGreaterThan(17.0)
    expect(cbrFromRaw.linkedProctor?.omcPct).toBeLessThan(18.5)
  })
})
