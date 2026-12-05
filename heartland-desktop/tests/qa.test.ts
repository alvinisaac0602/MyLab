import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createLocation } from '../src/main/services/sitedata'
import { createSample, getSample } from '../src/main/services/samples'
import {
  calculateLabTest,
  createLabTest,
  getLabTest,
  listStandards,
  saveLabMeasurements,
  submitLabTest
} from '../src/main/services/labTests'
import {
  calculateFieldTest,
  createFieldTest,
  getFieldTest,
  listFieldStandards,
  saveFieldMeasurements,
  submitFieldTest
} from '../src/main/services/fieldTests'
import {
  approveTest,
  getApprovalHistory,
  listQaQueue,
  releaseTest,
  reopenTest,
  requestCorrection,
  startReview
} from '../src/main/services/qa'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import type { SessionUser } from '../src/shared/types'

let t: ReturnType<typeof makeCtx>
let dir: SessionUser, eng: SessionUser, tech: SessionUser, outsider: SessionUser
let projectId: number, locationId: number, sampleId: number

beforeEach(async () => {
  t = makeCtx()
  dir = await seedDirector(t.ctx)
  eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
  tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
  outsider = await seedUser(t.ctx, dir, 'tech2', 'TECHNICIAN')
  const clientId = createClient(t.ctx.db, dir, { name: 'QA Client' }).id
  projectId = createProject(t.ctx.db, dir, {
    name: 'QA Controlled Project',
    clientId,
    location: 'North Site',
    projectType: 'Materials Testing',
    assignments: [
      { userId: eng.id, role: 'ENGINEER' },
      { userId: tech.id, role: 'TECHNICIAN' }
    ]
  }).id
  locationId = createLocation(t.ctx.db, tech, { projectId, name: 'TP-1' }).id
  sampleId = createSample(t.ctx.db, tech, { projectId, locationId, sampleType: 'BULK' }).id
})
afterEach(() => t.cleanup())

function setupSubmittedLab(): number {
  const stdId = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
  const lt = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'MOISTURE_CONTENT', standardEditionId: stdId })
  saveLabMeasurements(t.ctx.db, tech, {
    id: lt.id,
    rawInput: { trials: [{ containerId: 'T1', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }] }
  })
  calculateLabTest(t.ctx.db, tech, { id: lt.id })
  submitLabTest(t.ctx.db, tech, { id: lt.id })
  return lt.id
}

function setupSubmittedField(): number {
  const stdId = listFieldStandards(t.ctx.db, { testTypeCode: 'SPT' })[0].id
  const ft = createFieldTest(t.ctx.db, tech, { projectId, locationId, testTypeCode: 'SPT', standardEditionId: stdId })
  saveFieldMeasurements(t.ctx.db, tech, {
    id: ft.id,
    rawInput: {
      depthFromM: 2,
      seatingBlows: 3,
      seatingPenetrationMm: 150,
      increment1Blows: 5,
      increment1PenetrationMm: 150,
      increment2Blows: 7,
      increment2PenetrationMm: 150,
      groundwaterDepthM: null,
      soilDescription: 'Sand',
      hammerType: 'Auto',
      energyRatioPct: null,
      cbFactor: null,
      csFactor: null,
      crFactor: null
    }
  })
  calculateFieldTest(t.ctx.db, tech, { id: ft.id })
  submitFieldTest(t.ctx.db, tech, { id: ft.id })
  return ft.id
}

describe('full QA lifecycle for lab and field tests', () => {
  it('supports SUBMITTED -> UNDER_REVIEW -> CORRECTION_REQUESTED -> resubmit -> APPROVED -> RELEASED', () => {
    const labId = setupSubmittedLab()
    const fieldId = setupSubmittedField()

    expect(listQaQueue(t.ctx.db, eng)).toHaveLength(2)
    expect(listQaQueue(t.ctx.db, outsider)).toHaveLength(0)

    startReview(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: 'Checking moisture trials' })
    expect(getLabTest(t.ctx.db, eng, labId).status).toBe('UNDER_REVIEW')

    expect(() =>
      requestCorrection(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: 'bad' })
    ).toThrow(/at least 5/)
    requestCorrection(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: 'Verify tare weight of Tin 1' })
    expect(getLabTest(t.ctx.db, tech, labId).status).toBe('CORRECTION_REQUESTED')

    // Technician fixes and resubmits
    saveLabMeasurements(t.ctx.db, tech, {
      id: labId,
      rawInput: { trials: [{ containerId: 'T1', containerMassG: 20, wetSoilPlusContainerG: 142, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: labId })
    submitLabTest(t.ctx.db, tech, { id: labId })

    // Engineer approves lab & field tests; sample becomes TESTED; only Director can release
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: 'Verified' })
    expect(getLabTest(t.ctx.db, eng, labId).status).toBe('APPROVED')
    expect(getSample(t.ctx.db, sampleId).status).toBe('TESTED')

    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: fieldId, comments: 'N-value verified' })
    expect(getFieldTest(t.ctx.db, eng, fieldId).status).toBe('APPROVED')

    expect(() => releaseTest(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: '' })).toThrow(/permission/)
    releaseTest(t.ctx.db, dir, { testCategory: 'LAB', testId: labId, comments: 'Released for reporting' })
    expect(getLabTest(t.ctx.db, dir, labId).status).toBe('RELEASED')

    const hist = getApprovalHistory(t.ctx.db, dir, { testCategory: 'LAB', testId: labId })
    expect(hist.map((h) => h.action)).toEqual(['RELEASED', 'APPROVED', 'SUBMITTED', 'CORRECTION_REQUESTED', 'REVIEW_STARTED', 'SUBMITTED'])
  })
})

describe('self-approval prevention and post-approval protection', () => {
  it('blocks non-Director self-approval while allowing Directors to approve directly with audit tracking', () => {
    const stdId = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    const extraPerms: SessionUser['permissions'] = ['measurements.enter', 'results.submit']
    const engWithEntry: SessionUser = {
      ...eng,
      permissions: [...new Set([...eng.permissions, ...extraPerms])]
    }

    const engLt = createLabTest(t.ctx.db, engWithEntry, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: stdId
    })
    saveLabMeasurements(t.ctx.db, engWithEntry, {
      id: engLt.id,
      rawInput: { trials: [{ containerId: 'E1', containerMassG: 20, wetSoilPlusContainerG: 130, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, engWithEntry, { id: engLt.id })
    submitLabTest(t.ctx.db, engWithEntry, { id: engLt.id })

    expect(() => approveTest(t.ctx.db, engWithEntry, { testCategory: 'LAB', testId: engLt.id, comments: '' })).toThrow(
      /Self-approval is prohibited/
    )
    expect(() =>
      approveTest(t.ctx.db, engWithEntry, {
        testCategory: 'LAB',
        testId: engLt.id,
        selfApprovalException: true,
        comments: 'Attempted bypass'
      })
    ).toThrow(/Only a Director/)

    const lt = createLabTest(t.ctx.db, dir, { projectId, sampleId, testTypeCode: 'MOISTURE_CONTENT', standardEditionId: stdId })
    saveLabMeasurements(t.ctx.db, dir, {
      id: lt.id,
      rawInput: { trials: [{ containerId: 'D1', containerMassG: 20, wetSoilPlusContainerG: 130, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, dir, { id: lt.id })
    submitLabTest(t.ctx.db, dir, { id: lt.id })

    approveTest(t.ctx.db, dir, {
      testCategory: 'LAB',
      testId: lt.id,
      comments: ''
    })
    expect(getLabTest(t.ctx.db, dir, lt.id).status).toBe('APPROVED')
    const hist = getApprovalHistory(t.ctx.db, dir, { testCategory: 'LAB', testId: lt.id })
    expect(hist[0].selfApprovalException).toBe(true)
  })

  it('prevents silent edits after approval and requires explicit reopen + reapproval', () => {
    const labId = setupSubmittedLab()
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: 'Approved' })

    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: labId,
        rawInput: { trials: [{ containerId: 'T1', containerMassG: 20, wetSoilPlusContainerG: 145, drySoilPlusContainerG: 120 }] }
      })
    ).toThrow(/APPROVED/)
    expect(() => calculateLabTest(t.ctx.db, eng, { id: labId })).toThrow(/Approved/)

    expect(() => reopenTest(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, reason: 'Edit needed' })).toThrow(/permission/)
    reopenTest(t.ctx.db, dir, { testCategory: 'LAB', testId: labId, reason: 'Correct specimen label typo' })
    expect(getLabTest(t.ctx.db, tech, labId).status).toBe('CORRECTION_REQUESTED')

    saveLabMeasurements(t.ctx.db, tech, {
      id: labId,
      rawInput: { trials: [{ containerId: 'T1-A', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }] }
    })
    calculateLabTest(t.ctx.db, tech, { id: labId })
    submitLabTest(t.ctx.db, tech, { id: labId })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: labId, comments: 'Re-approved after label fix' })
    expect(getLabTest(t.ctx.db, dir, labId).status).toBe('APPROVED')
  })

  it('enforces append-only triggers on approvals table', () => {
    const labId = setupSubmittedLab()
    expect(() => t.ctx.db.exec("UPDATE approvals SET comments = 'tampered'")).toThrow(/append-only/)
    expect(() => t.ctx.db.exec('DELETE FROM approvals')).toThrow(/append-only/)
    expect(getApprovalHistory(t.ctx.db, dir, { testCategory: 'LAB', testId: labId })).toHaveLength(1)
  })
})

describe('migration from Phase 5 database', () => {
  it('upgrades a v5 database to v6 with append-only approvals', () => {
    const file = join(t.ctx.dataDir, 'v5.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    for (let i = 0; i < 5; i++) old.exec(migrations[i].sql)
    old.exec('PRAGMA user_version = 5')
    expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
    expect(old.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='approvals'").all()).toHaveLength(1)
    old.close()
  })
})
