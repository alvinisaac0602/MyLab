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
  getLabTest,
  listLabTests,
  listStandards,
  saveLabMeasurements,
  submitLabTest
} from '../src/main/services/labTests'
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
  it('seeds verified standards for all 5 implemented lab tests and marks unimplemented types', () => {
    const all = listStandards(t.ctx.db)
    expect(all.length).toBeGreaterThanOrEqual(10)
    expect(listStandards(t.ctx.db, { testTypeCode: 'CBR' }).map((s) => s.standardCode).sort()).toEqual([
      'ASTM D1883',
      'BS 1377-4'
    ])
    const unimpl = t.ctx.db.prepare('SELECT code, is_implemented FROM test_types WHERE is_implemented = 0').all() as {
      code: string
    }[]
    expect(unimpl.map((u) => u.code).sort()).toEqual(['PROCTOR', 'SPECIFIC_GRAVITY', 'UCS'])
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
