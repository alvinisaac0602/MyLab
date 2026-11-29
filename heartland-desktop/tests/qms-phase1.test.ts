import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { currentSchemaVersion, migrate } from '../src/main/db/database'
import { migrations as allMigrations } from '../src/main/db/migrations'
import { requirePermission, hasPermission } from '../src/main/services/permissions'
import {
  assessRequirement,
  getQmsDashboard,
  listFrameworks,
  listRequirements,
  updateFramework
} from '../src/main/services/qmsCompliance'
import {
  acknowledgeQmsRevision,
  attachFileToQmsRevision,
  createQmsDocument,
  createQmsDocumentRevision,
  openQmsRevisionFile,
  transitionQmsDocumentRevision
} from '../src/main/services/qmsDocuments'
import {
  addEquipmentCalibration,
  addEquipmentMaintenance,
  addEquipmentVerification,
  assignEquipmentToLabTest,
  createEquipment,
  getEquipment,
  reportEquipmentIncident,
  reviewEquipmentIncident
} from '../src/main/services/qmsEquipment'
import { createQmsEvidence, openQmsEvidenceFile } from '../src/main/services/qmsEvidence'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'

let t: ReturnType<typeof makeCtx>
let scratchDir: string

beforeEach(() => {
  t = makeCtx()
  scratchDir = mkdtempSync(join(tmpdir(), 'qms-files-'))
})

afterEach(() => {
  t.cleanup()
  rmSync(scratchDir, { recursive: true, force: true })
})

describe('QMS Phase 1: migration, frameworks, documents, equipment & evidence', () => {
  it('upgrades a v8 database to v9 cleanly and seeds separate ISO 17025, UNBS LRS, UGANAS and US frameworks', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'heartland-v8-'))
    const file = join(tmp, 'legacy.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    old.exec('BEGIN IMMEDIATE')
    for (const m of allMigrations.filter((x) => x.version <= 8)) {
      old.exec(m.sql)
    }
    old.exec('PRAGMA user_version = 8')
    old.exec('COMMIT')
    old.close()

    const migrated = new DatabaseSync(file)
    migrated.exec('PRAGMA foreign_keys = ON')
    const ver = migrate(migrated)
    expect(ver).toBe(allMigrations[allMigrations.length - 1].version)
    expect(currentSchemaVersion(migrated)).toBeGreaterThanOrEqual(9)

    const fws = listFrameworks(migrated)
    const codes = fws.map((f) => f.code)
    expect(codes).toContain('ISO-17025-2017')
    expect(codes).toContain('UNBS-LRS')
    expect(codes).toContain('UGANAS-ACC')
    expect(codes).toContain('UGANDA-US')

    const lrs = fws.find((f) => f.code === 'UNBS-LRS')!
    const uganas = fws.find((f) => f.code === 'UGANAS-ACC')!
    expect(lrs.kind).toBe('RECOGNITION')
    expect(lrs.isApplicable).toBe(true)
    expect(uganas.kind).toBe('ACCREDITATION')
    expect(uganas.isApplicable).toBe(false)

    // Seeded requirements start NOT_ASSESSED rather than fake compliance.
    const isoReqs = listRequirements(migrated, { frameworkId: fws.find((f) => f.code === 'ISO-17025-2017')!.id })
    expect(isoReqs.length).toBeGreaterThanOrEqual(20)
    expect(isoReqs.every((r) => r.implementationStatus === 'NOT_ASSESSED')).toBe(true)
    migrated.close()
    rmSync(tmp, { recursive: true, force: true })
  })

  it('enforces backend QMS permissions and prevents technicians from approving controlled documents', async () => {
    const dir = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, dir, 'tech_qms', 'TECHNICIAN')

    expect(hasPermission(tech, 'qms.view')).toBe(true)
    expect(hasPermission(tech, 'qms.documents.approve')).toBe(false)
    expect(() => requirePermission(tech, 'qms.frameworks.manage')).toThrow(/permission/)

    const doc = createQmsDocument(t.ctx.db, dir, {
      documentNumber: 'HEL/SOP/01',
      title: 'Moisture Content Test SOP',
      category: 'SOP',
      department: 'Laboratory',
      distributionScope: 'ALL_STAFF',
      versionLabel: 'Rev 1.0',
      changeDescription: 'Initial issue'
    })
    const rev1 = doc.revisions[0]
    transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev1.id, action: 'SUBMIT_FOR_REVIEW' })

    expect(() =>
      transitionQmsDocumentRevision(t.ctx.db, tech, { revisionId: rev1.id, action: 'APPROVE' })
    ).toThrow(/permission/)
  })

  it('runs full document control lifecycle, verifies SHA-256 files, prevents deleting published revisions, and logs acknowledgements', async () => {
    const dir = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, dir, 'tech_ack', 'TECHNICIAN')

    const pdfPath = join(scratchDir, 'SOP-02.pdf')
    writeFileSync(pdfPath, '%PDF-1.4\n%Mock controlled procedure bytes for hash verification\n')

    const doc = createQmsDocument(t.ctx.db, dir, {
      documentNumber: 'HEL/SOP/02',
      title: 'Sieve Analysis Controlled Procedure',
      category: 'TESTING_PROCEDURE',
      department: 'Soils',
      distributionScope: 'ALL_STAFF',
      versionLabel: 'Rev 1.0',
      changeDescription: 'Initial release'
    })
    const rev1Id = doc.revisions[0].id
    await attachFileToQmsRevision(t.ctx, dir, rev1Id, pdfPath)

    transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev1Id, action: 'SUBMIT_FOR_REVIEW' })
    transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev1Id, action: 'MARK_REVIEWED' })
    transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev1Id, action: 'APPROVE' })
    const published = transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev1Id, action: 'PUBLISH' })
    expect(published.publishedVersionLabel).toBe('Rev 1.0')

    // Published revision cannot be overwritten or deleted
    await expect(attachFileToQmsRevision(t.ctx, dir, rev1Id, pdfPath)).rejects.toThrow(/PUBLISHED/)
    expect(() => t.ctx.db.prepare('DELETE FROM qms_document_revisions WHERE id = ?').run(rev1Id)).toThrow(
      /cannot be deleted/
    )

    // Integrity check resolves stored file
    const resolved = await openQmsRevisionFile(t.ctx, rev1Id)
    expect(resolved.fileName).toBe('SOP-02.pdf')

    // Technician acknowledges reading
    const acked = acknowledgeQmsRevision(t.ctx.db, tech, { revisionId: rev1Id })
    expect(acked.acknowledgements).toHaveLength(1)
    expect(acked.acknowledgements[0].username).toBe('tech_ack')

    // Creating and publishing Rev 2 supersedes Rev 1
    const withRev2 = createQmsDocumentRevision(t.ctx.db, dir, {
      documentId: doc.id,
      versionLabel: 'Rev 2.0',
      changeDescription: 'Aligned with BS EN ISO 17892-4:2016'
    })
    const rev2Id = withRev2.revisions[0].id
    transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev2Id, action: 'SUBMIT_FOR_REVIEW' })
    transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev2Id, action: 'APPROVE' })
    const afterPub2 = transitionQmsDocumentRevision(t.ctx.db, dir, { revisionId: rev2Id, action: 'PUBLISH' })
    expect(afterPub2.publishedVersionLabel).toBe('Rev 2.0')
    expect(afterPub2.revisions.find((r) => r.id === rev1Id)?.status).toBe('SUPERSEDED')
  })

  it('manages equipment calibrations/verifications, enforces BLOCK vs WARN on lab test assignment & submission, and preserves historical tests on failure impact review', async () => {
    const dir = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, dir, 'eng_eq', 'ENGINEER')
    const client = createClient(t.ctx.db, dir, { name: 'KCCA Roads' })
    const proj = createProject(t.ctx.db, dir, {
      name: 'Kampala Junction Rehabilitation',
      clientId: client.id,
      location: 'Kampala',
      projectType: 'Road and Pavement',
      assignments: [{ userId: eng.id, role: 'ENGINEER' }]
    })
    const sample = createSample(t.ctx.db, dir, {
      projectId: proj.id,
      sampleType: 'DISTURBED',
      description: 'Subgrade soil'
    })
    const mcStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0]
    const labTest = createLabTest(t.ctx.db, dir, {
      projectId: proj.id,
      sampleId: sample.id,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: mcStd.id,
      testDate: '2026-02-15'
    })
    saveLabMeasurements(t.ctx.db, dir, {
      id: labTest.id,
      rawInput: {
        trials: [{ containerId: 'T1', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }]
      }
    })
    calculateLabTest(t.ctx.db, dir, { id: labTest.id })

    // 1. Expired balance with BLOCK mode prevents assignment & submission
    const blockedBal = createEquipment(t.ctx.db, dir, {
      equipmentCode: 'EQ-BAL-EXP',
      name: 'Expired Balance',
      category: 'WEIGHING_BALANCE',
      calibrationIntervalDays: 365,
      nextCalibrationDate: '2020-01-01',
      restrictionMode: 'BLOCK'
    })
    expect(() =>
      assignEquipmentToLabTest(t.ctx.db, dir, { labTestId: labTest.id, equipmentId: blockedBal.id })
    ).toThrow(/Calibration expired/)

    // 2. Expired oven with WARN mode allows assignment with warning
    const warnOven = createEquipment(t.ctx.db, dir, {
      equipmentCode: 'EQ-OVN-01',
      name: 'Drying Oven 110C',
      category: 'DRYING_OVEN',
      calibrationIntervalDays: 365,
      nextCalibrationDate: '2022-01-01',
      restrictionMode: 'WARN'
    })
    const assigned = assignEquipmentToLabTest(t.ctx.db, dir, { labTestId: labTest.id, equipmentId: warnOven.id })
    expect(assigned.warnings.length).toBeGreaterThan(0)

    // Calibrate the oven with certificate -> clears expiration & allows valid submission
    const certPath = join(scratchDir, 'oven-cert.pdf')
    writeFileSync(certPath, '%PDF-1.4\n%UNBS calibration cert\n')
    await addEquipmentCalibration(
      t.ctx,
      dir,
      {
        equipmentId: warnOven.id,
        calibrationDate: '2026-02-01',
        dueDate: '2099-02-01',
        provider: 'UNBS Metrology',
        certificateNumber: 'UNBS/CAL/2026/099',
        result: 'PASS',
        attachFile: false
      },
      certPath
    )
    addEquipmentVerification(t.ctx.db, dir, {
      equipmentId: warnOven.id,
      verificationDate: '2026-02-10',
      nextDueDate: '2099-05-10',
      methodReference: 'Calibrated thermometer check',
      result: 'PASS'
    })
    addEquipmentMaintenance(t.ctx.db, dir, {
      equipmentId: warnOven.id,
      maintenanceType: 'PREVENTIVE',
      maintenanceDate: '2026-02-10',
      performedBy: 'Lab Tech',
      description: 'Cleaned chamber and checked door gasket'
    })

    // Submit historical lab test while oven is in service
    const submitted = submitLabTest(t.ctx.db, dir, { id: labTest.id })
    expect(submitted.status).toBe('SUBMITTED')

    // Report subsequent incident -> equipment goes OUT_OF_SERVICE, historical test is NOT auto-invalidated, and appears in impact review
    const afterInc = reportEquipmentIncident(t.ctx.db, dir, {
      equipmentId: warnOven.id,
      reportedDate: '2026-02-20',
      description: 'Thermostat drifted 8 degrees above setpoint',
      takenOutOfService: true,
      affectedFromDate: '2026-02-01',
      affectedToDate: '2026-02-20'
    })
    expect(afterInc.status).toBe('OUT_OF_SERVICE')
    expect(afterInc.incidents[0].affectedTests.some((x) => x.labTestId === labTest.id)).toBe(true)
    const testStillSubmitted = t.ctx.db
      .prepare('SELECT status FROM laboratory_tests WHERE id = ?')
      .get(labTest.id) as { status: string }
    expect(testStillSubmitted.status).toBe('SUBMITTED')

    const reviewed = reviewEquipmentIncident(t.ctx.db, dir, {
      incidentId: afterInc.incidents[0].id,
      impactReviewStatus: 'NO_IMPACT',
      impactAssessmentNotes: '105-110 C mass stability verified prior to thermostat drift'
    })
    expect(reviewed.incidents[0].impactReviewStatus).toBe('NO_IMPACT')
    const detailAfter = getEquipment(t.ctx.db, warnOven.id)
    expect(detailAfter.calibrations).toHaveLength(1)
  })

  it('links one evidence record to multiple requirements and keeps dashboard metrics separate from official accreditation claims', async () => {
    const dir = await seedDirector(t.ctx)
    const isoFw = listFrameworks(t.ctx.db).find((f) => f.code === 'ISO-17025-2017')!
    const reqs = listRequirements(t.ctx.db, { frameworkId: isoFw.id })
    const r64 = reqs.find((r) => r.requirementCode === 'ISO-6.4')!
    const r65 = reqs.find((r) => r.requirementCode === 'ISO-6.5')!

    const evPath = join(scratchDir, 'cal-traceability.pdf')
    writeFileSync(evPath, '%PDF-1.4\n%Evidence certificate\n')

    const ev = await createQmsEvidence(
      t.ctx,
      dir,
      {
        evidenceCode: 'EV-2026-01',
        title: 'UNBS Calibration Traceability Bundle',
        category: 'CALIBRATION_CERTIFICATE',
        approvalStatus: 'APPROVED',
        requirementIds: [r64.id, r65.id],
        equipmentIds: [],
        testTypeCodes: ['MOISTURE_CONTENT'],
        attachFile: false
      },
      evPath
    )
    expect(ev.links).toHaveLength(3)
    const resolved = await openQmsEvidenceFile(t.ctx, ev.id)
    expect(resolved.fileName).toBe('cal-traceability.pdf')

    // Assess ISO-6.4 as COMPLIANT + INTERNALLY_VERIFIED, while ISO-6.5 has evidence ONLY (still NOT_ASSESSED / UNVERIFIED)
    assessRequirement(t.ctx.db, dir, {
      id: r64.id,
      implementationStatus: 'COMPLIANT',
      effectivenessStatus: 'INTERNALLY_VERIFIED',
      formalAssessmentOutcome: 'CONFORMING',
      responsibleDepartment: 'Technical',
      assessmentNotes: 'Equipment register verified'
    })

    const dash = getQmsDashboard(t.ctx.db, dir, { frameworkId: isoFw.id })
    expect(dash.requirementsWithEvidence).toBe(2)
    expect(dash.implementationCounts.COMPLIANT).toBe(1)
    expect(dash.effectivenessCounts.INTERNALLY_VERIFIED).toBe(1)
    expect(dash.formalOutcomeCounts.CONFORMING).toBe(1)
    expect(dash.evidenceCompletenessPct).not.toBe(100)
    expect(dash.disclaimer).toContain('does not confer')

    // Admin can toggle UGANAS accreditation framework applicability independently of UNBS LRS
    const uganas = listFrameworks(t.ctx.db).find((f) => f.code === 'UGANAS-ACC')!
    const updated = updateFramework(t.ctx.db, dir, {
      id: uganas.id,
      name: uganas.name,
      edition: uganas.edition,
      kind: uganas.kind,
      authority: uganas.authority,
      description: uganas.description,
      scopeNotes: 'Enabled for future scope',
      isApplicable: true
    })
    expect(updated.isApplicable).toBe(true)
  })
})
