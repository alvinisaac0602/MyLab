import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject, setProjectArchived } from '../src/main/services/projects'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import {
  calculateFieldTest,
  createFieldTest,
  getFieldTest,
  listFieldStandards,
  listFieldTests,
  saveFieldMeasurements,
  submitFieldTest
} from '../src/main/services/fieldTests'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import type { SessionUser } from '../src/shared/types'

let t: ReturnType<typeof makeCtx>
let dir: SessionUser, eng: SessionUser, tech: SessionUser, outsider: SessionUser
let projectId: number, locationId: number, boreholeId: number

beforeEach(async () => {
  t = makeCtx()
  dir = await seedDirector(t.ctx)
  eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
  tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
  outsider = await seedUser(t.ctx, dir, 'tech2', 'TECHNICIAN')
  const clientId = createClient(t.ctx.db, dir, { name: 'Geotech Clients' }).id
  projectId = createProject(t.ctx.db, dir, {
    name: 'Tower Site Investigation',
    clientId,
    location: 'North Plot',
    projectType: 'Geotechnical Investigation',
    assignments: [
      { userId: eng.id, role: 'ENGINEER' },
      { userId: tech.id, role: 'TECHNICIAN' }
    ]
  }).id
  locationId = createLocation(t.ctx.db, tech, { projectId, name: 'Zone A' }).id
  boreholeId = createBorehole(t.ctx.db, tech, { projectId, locationId, reference: 'BH-01', depthM: 20 }).id
})
afterEach(() => t.cleanup())

describe('field standards seeding', () => {
  it('seeds verified standards for SPT, DCP, FDT and Rebound Hammer', () => {
    const all = listFieldStandards(t.ctx.db)
    expect(all.length).toBeGreaterThanOrEqual(8)
    expect(listFieldStandards(t.ctx.db, { testTypeCode: 'SPT' }).map((s) => s.standardCode).sort()).toEqual([
      'ASTM D1586',
      'BS 1377-9'
    ])
    expect(listFieldStandards(t.ctx.db, { testTypeCode: 'REBOUND_HAMMER' }).map((s) => s.standardCode).sort()).toEqual([
      'ASTM C805',
      'BS EN 12504-2'
    ])
  })
})

describe('field test lifecycle and relational integrity', () => {
  const stdId = (type: 'SPT' | 'DCP' | 'FDT' | 'REBOUND_HAMMER') => listFieldStandards(t.ctx.db, { testTypeCode: type })[0].id

  it('creates a field test, auto-numbers reference, and enforces project access scoping', () => {
    const created = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId,
      boreholeId,
      testTypeCode: 'SPT',
      standardEditionId: stdId('SPT'),
      testDate: '2026-04-02'
    })
    expect(created.testReference).toBe('FT-0001')
    expect(created.locationName).toBe('Zone A')
    expect(created.boreholeReference).toBe('BH-01')

    expect(listFieldTests(t.ctx.db, tech)).toHaveLength(1)
    expect(listFieldTests(t.ctx.db, outsider)).toHaveLength(0)
    expect(() => getFieldTest(t.ctx.db, outsider, created.id)).toThrow(/access/)
    expect(() =>
      createFieldTest(t.ctx.db, eng, { projectId, locationId, testTypeCode: 'DCP', standardEditionId: stdId('DCP') })
    ).toThrow(/permission/)
  })

  it('prevents cross-project location or borehole linkage at service and DB levels', () => {
    const cId = createClient(t.ctx.db, dir, { name: 'Other Client' }).id
    const p2 = createProject(t.ctx.db, dir, { name: 'Other Site', clientId: cId, location: 'South', projectType: 'Earthworks' }).id
    const loc2 = createLocation(t.ctx.db, dir, { projectId: p2, name: 'Zone Z' }).id
    const bh2 = createBorehole(t.ctx.db, dir, { projectId: p2, locationId: loc2, reference: 'BH-Z', depthM: 10 }).id
    const sid = stdId('SPT')

    expect(() =>
      createFieldTest(t.ctx.db, tech, { projectId, locationId: loc2, testTypeCode: 'SPT', standardEditionId: sid })
    ).toThrow(/does not belong/)
    expect(() =>
      createFieldTest(t.ctx.db, tech, { projectId, locationId, boreholeId: bh2, testTypeCode: 'SPT', standardEditionId: sid })
    ).toThrow(/does not belong/)
    expect(() =>
      t.ctx.db
        .prepare("INSERT INTO field_tests (project_id, location_id, test_type_code, standard_edition_id, test_reference) VALUES (?,?,'SPT',?,'BAD')")
        .run(projectId, loc2, sid)
    ).toThrow(/FOREIGN KEY/)
  })

  it('preserves measurement revisions and calculation runs, blocks stale submit, and locks after submit', () => {
    const test = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId,
      testTypeCode: 'DCP',
      standardEditionId: stdId('DCP')
    })

    saveFieldMeasurements(t.ctx.db, tech, {
      id: test.id,
      rawInput: {
        initialDepthMm: 0,
        soilProfileNotes: '',
        includeEmpiricalCbrEstimate: false,
        readings: [{ cumulativeBlows: 0, penetrationMm: 0 }, { cumulativeBlows: 5, penetrationMm: 50 }]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: test.id })

    // Save rev 2 without recalculating
    saveFieldMeasurements(t.ctx.db, tech, {
      id: test.id,
      rawInput: {
        initialDepthMm: 0,
        soilProfileNotes: '',
        includeEmpiricalCbrEstimate: false,
        readings: [{ cumulativeBlows: 0, penetrationMm: 0 }, { cumulativeBlows: 5, penetrationMm: 100 }]
      }
    })
    expect(() => submitFieldTest(t.ctx.db, tech, { id: test.id })).toThrow(/Recalculate/)

    const calc2 = calculateFieldTest(t.ctx.db, tech, { id: test.id })
    expect(calc2.measurements.map((m) => m.revisionNo)).toEqual([2, 1])
    expect(calc2.resultsHistory.map((r) => r.runNo)).toEqual([2, 1])
    expect(calc2.resultsHistory[0].isCurrent).toBe(true)
    expect(calc2.resultsHistory[1].isCurrent).toBe(false)

    const sub = submitFieldTest(t.ctx.db, tech, { id: test.id })
    expect(sub.status).toBe('SUBMITTED')
    expect(() =>
      saveFieldMeasurements(t.ctx.db, tech, {
        id: test.id,
        rawInput: {
          initialDepthMm: 0,
          soilProfileNotes: '',
          includeEmpiricalCbrEstimate: false,
          readings: [{ cumulativeBlows: 0, penetrationMm: 0 }, { cumulativeBlows: 5, penetrationMm: 100 }]
        }
      })
    ).toThrow(/SUBMITTED/)
  })

  it('blocks mutations on archived projects', () => {
    const test = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId,
      testTypeCode: 'SPT',
      standardEditionId: stdId('SPT')
    })
    setProjectArchived(t.ctx.db, dir, { id: projectId, archived: true, reason: 'completed' })
    expect(() =>
      saveFieldMeasurements(t.ctx.db, tech, {
        id: test.id,
        rawInput: {
          depthFromM: 1,
          seatingBlows: 2,
          seatingPenetrationMm: 150,
          increment1Blows: 4,
          increment1PenetrationMm: 150,
          increment2Blows: 5,
          increment2PenetrationMm: 150,
          groundwaterDepthM: null,
          soilDescription: '',
          hammerType: '',
          energyRatioPct: null,
          cbFactor: null,
          csFactor: null,
          crFactor: null
        }
      })
    ).toThrow(/archived/)
  })
})

describe('migration from Phase 3 database', () => {
  it('upgrades a v3 database cleanly and seeds field standards', () => {
    const file = join(t.ctx.dataDir, 'v3.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    old.exec(migrations[0].sql)
    old.exec(migrations[1].sql)
    old.exec(migrations[2].sql)
    old.exec('PRAGMA user_version = 3')
    expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
    expect(
      old.prepare("SELECT name FROM sqlite_master WHERE name IN ('field_tests','field_test_measurements','field_test_results')").all()
    ).toHaveLength(3)
    expect((old.prepare("SELECT COUNT(*) c FROM test_types WHERE category = 'FIELD'").get() as { c: number }).c).toBe(4)
    old.close()
  })
})
