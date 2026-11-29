import { rmSync } from 'node:fs'
import type { AppContext } from '../context'
import { transaction, type Db } from '../db/database'
import type {
  AffectedLabTestRef,
  EquipmentCalibrationRecord,
  EquipmentCategory,
  EquipmentComplianceFlag,
  EquipmentCondition,
  EquipmentDetail,
  EquipmentIncidentRecord,
  EquipmentMaintenanceRecord,
  EquipmentRecord,
  EquipmentRestrictionMode,
  EquipmentStatus,
  EquipmentVerificationRecord,
  LabTestEquipmentRecord
} from '@shared/qms'
import type { SessionUser } from '@shared/types'
import {
  equipmentCalibrationCreateSchema,
  equipmentCreateSchema,
  equipmentIncidentCreateSchema,
  equipmentIncidentReviewSchema,
  equipmentListSchema,
  equipmentMaintenanceCreateSchema,
  equipmentUpdateSchema,
  equipmentVerificationCreateSchema,
  labTestEquipmentSchema
} from '@shared/schemas-qms'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, mapDbError } from './access'
import { audit } from './audit'
import { resolveQmsFile, storeQmsFile } from './qmsFiles'

interface EquipmentRow {
  id: number
  equipment_code: string
  name: string
  category: EquipmentCategory
  manufacturer: string
  model: string
  serial_number: string
  location: string
  responsible_user_id: number | null
  responsible_user_name: string | null
  date_acquired: string | null
  commissioning_date: string | null
  measurement_range: string
  accuracy_spec: string
  calibration_interval_days: number | null
  last_calibration_date: string | null
  next_calibration_date: string | null
  verification_interval_days: number | null
  last_verification_date: string | null
  next_verification_date: string | null
  maintenance_interval_days: number | null
  next_maintenance_date: string | null
  condition: EquipmentCondition
  status: EquipmentStatus
  restriction_mode: EquipmentRestrictionMode
  operating_instructions_doc_id: number | null
  operating_instructions_doc_no: string | null
  applicable_test_types: string
  notes: string
  created_at: string
  updated_at: string
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export function evaluateEquipmentCompliance(
  r: {
    status: EquipmentStatus
    next_calibration_date: string | null
    next_verification_date: string | null
    calibration_interval_days: number | null
  },
  todayIso: string,
  hasCalCert: boolean
): { complianceFlag: EquipmentComplianceFlag; warnings: string[] } {
  const warnings: string[] = []
  let flag: EquipmentComplianceFlag = 'OK'

  if (r.status === 'RETIRED') {
    warnings.push('Equipment is RETIRED')
    return { complianceFlag: 'RETIRED', warnings }
  }
  if (r.status === 'OUT_OF_SERVICE' || r.status === 'UNDER_MAINTENANCE') {
    warnings.push(`Equipment status is ${r.status.replace(/_/g, ' ')}`)
    flag = 'OUT_OF_SERVICE'
  }
  if (r.next_calibration_date) {
    if (r.next_calibration_date < todayIso) {
      warnings.push(`Calibration expired on ${r.next_calibration_date}`)
      if (flag === 'OK') flag = 'CALIBRATION_EXPIRED'
    } else if (r.next_calibration_date <= addDays(todayIso, 30)) {
      warnings.push(`Calibration due soon (${r.next_calibration_date})`)
      if (flag === 'OK') flag = 'CALIBRATION_DUE_SOON'
    }
  } else if (r.calibration_interval_days && !hasCalCert) {
    warnings.push('No calibration schedule or certificate recorded')
    if (flag === 'OK') flag = 'MISSING_CERTIFICATE'
  }
  if (r.next_verification_date && r.next_verification_date < todayIso) {
    warnings.push(`Intermediate verification overdue (${r.next_verification_date})`)
    if (flag === 'OK') flag = 'VERIFICATION_EXPIRED'
  }

  return { complianceFlag: flag, warnings }
}

const EQ_SELECT = `SELECT e.*, u.full_name AS responsible_user_name, d.document_number AS operating_instructions_doc_no
  FROM equipment e
  LEFT JOIN users u ON u.id = e.responsible_user_id
  LEFT JOIN qms_documents d ON d.id = e.operating_instructions_doc_id`

function hydrateEquipment(db: Db, r: EquipmentRow, todayIso: string): EquipmentRecord {
  const calCertCount = (
    db
      .prepare("SELECT COUNT(*) AS c FROM equipment_calibrations WHERE equipment_id = ? AND result IN ('PASS','PASS_WITH_ADJUSTMENT')")
      .get(r.id) as { c: number }
  ).c
  const openIncidents = (
    db
      .prepare("SELECT COUNT(*) AS c FROM equipment_incidents WHERE equipment_id = ? AND impact_review_status = 'PENDING_REVIEW'")
      .get(r.id) as { c: number }
  ).c
  const evalRes = evaluateEquipmentCompliance(r, todayIso, calCertCount > 0)
  return {
    id: r.id,
    equipmentCode: r.equipment_code,
    name: r.name,
    category: r.category,
    manufacturer: r.manufacturer,
    model: r.model,
    serialNumber: r.serial_number,
    location: r.location,
    responsibleUserId: r.responsible_user_id,
    responsibleUserName: r.responsible_user_name,
    dateAcquired: r.date_acquired,
    commissioningDate: r.commissioning_date,
    measurementRange: r.measurement_range,
    accuracySpec: r.accuracy_spec,
    calibrationIntervalDays: r.calibration_interval_days,
    lastCalibrationDate: r.last_calibration_date,
    nextCalibrationDate: r.next_calibration_date,
    verificationIntervalDays: r.verification_interval_days,
    lastVerificationDate: r.last_verification_date,
    nextVerificationDate: r.next_verification_date,
    maintenanceIntervalDays: r.maintenance_interval_days,
    nextMaintenanceDate: r.next_maintenance_date,
    condition: r.condition,
    status: r.status,
    restrictionMode: r.restriction_mode,
    operatingInstructionsDocId: r.operating_instructions_doc_id,
    operatingInstructionsDocNo: r.operating_instructions_doc_no,
    applicableTestTypes: JSON.parse(r.applicable_test_types || '[]') as string[],
    notes: r.notes,
    complianceFlag: evalRes.complianceFlag,
    warnings: evalRes.warnings,
    hasCalibrationCertificate: calCertCount > 0,
    openIncidentCount: openIncidents,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

export function listEquipment(db: Db, input: z.input<typeof equipmentListSchema> = {}): EquipmentRecord[] {
  const f = equipmentListSchema.parse(input)
  const like = f.search ? `%${f.search.replace(/[%_]/g, (c) => '\\' + c)}%` : null
  const todayIso = new Date().toISOString().slice(0, 10)
  const rows = db
    .prepare(
      `${EQ_SELECT}
       WHERE (?1 IS NULL OR e.category = ?1)
         AND (?2 IS NULL OR e.status = ?2)
         AND (?3 IS NULL OR e.equipment_code LIKE ?3 ESCAPE '\\' OR e.name LIKE ?3 ESCAPE '\\' OR e.serial_number LIKE ?3 ESCAPE '\\' OR e.location LIKE ?3 ESCAPE '\\')
       ORDER BY e.equipment_code`
    )
    .all(f.category ?? null, f.status ?? null, like) as unknown as EquipmentRow[]
  return rows.map((r) => hydrateEquipment(db, r, todayIso))
}

export function getEquipment(db: Db, id: number): EquipmentDetail {
  const row = db.prepare(`${EQ_SELECT} WHERE e.id = ?`).get(id) as unknown as EquipmentRow | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Equipment record not found')
  const todayIso = new Date().toISOString().slice(0, 10)
  const base = hydrateEquipment(db, row, todayIso)

  const calibrations = (
    db
      .prepare(
        `SELECT c.*, u.full_name AS recorded_by_name
         FROM equipment_calibrations c LEFT JOIN users u ON u.id = c.recorded_by
         WHERE c.equipment_id = ? ORDER BY c.calibration_date DESC, c.id DESC`
      )
      .all(id) as unknown as {
      id: number
      equipment_id: number
      calibration_date: string
      due_date: string | null
      provider: string
      certificate_number: string
      traceability_notes: string
      uncertainty_notes: string
      result: 'PASS' | 'PASS_WITH_ADJUSTMENT' | 'FAIL'
      file_name: string | null
      mime_type: string | null
      size_bytes: number | null
      sha256: string | null
      recorded_by_name: string | null
      recorded_at: string
    }[]
  ).map(
    (c): EquipmentCalibrationRecord => ({
      id: c.id,
      equipmentId: c.equipment_id,
      calibrationDate: c.calibration_date,
      dueDate: c.due_date,
      provider: c.provider,
      certificateNumber: c.certificate_number,
      traceabilityNotes: c.traceability_notes,
      uncertaintyNotes: c.uncertainty_notes,
      result: c.result,
      fileName: c.file_name,
      mimeType: c.mime_type,
      sizeBytes: c.size_bytes,
      sha256: c.sha256,
      recordedByName: c.recorded_by_name,
      recordedAt: c.recorded_at
    })
  )

  const verifications = (
    db
      .prepare(
        `SELECT v.*, u1.full_name AS performed_by_name, u2.full_name AS recorded_by_name
         FROM equipment_verifications v
         LEFT JOIN users u1 ON u1.id = v.performed_by
         LEFT JOIN users u2 ON u2.id = v.recorded_by
         WHERE v.equipment_id = ? ORDER BY v.verification_date DESC, v.id DESC`
      )
      .all(id) as unknown as {
      id: number
      equipment_id: number
      verification_date: string
      next_due_date: string | null
      method_reference: string
      reference_standard: string
      result: 'PASS' | 'FAIL'
      notes: string
      performed_by_name: string | null
      recorded_by_name: string | null
      recorded_at: string
    }[]
  ).map(
    (v): EquipmentVerificationRecord => ({
      id: v.id,
      equipmentId: v.equipment_id,
      verificationDate: v.verification_date,
      nextDueDate: v.next_due_date,
      methodReference: v.method_reference,
      referenceStandard: v.reference_standard,
      result: v.result,
      notes: v.notes,
      performedByName: v.performed_by_name,
      recordedByName: v.recorded_by_name,
      recordedAt: v.recorded_at
    })
  )

  const maintenance = (
    db
      .prepare(
        `SELECT m.*, u.full_name AS recorded_by_name
         FROM equipment_maintenance m LEFT JOIN users u ON u.id = m.recorded_by
         WHERE m.equipment_id = ? ORDER BY m.maintenance_date DESC, m.id DESC`
      )
      .all(id) as unknown as {
      id: number
      equipment_id: number
      maintenance_type: 'PREVENTIVE' | 'CORRECTIVE' | 'SERVICING'
      maintenance_date: string
      next_due_date: string | null
      performed_by: string
      description: string
      status: 'COMPLETED' | 'OPEN'
      recorded_by_name: string | null
      recorded_at: string
    }[]
  ).map(
    (m): EquipmentMaintenanceRecord => ({
      id: m.id,
      equipmentId: m.equipment_id,
      maintenanceType: m.maintenance_type,
      maintenanceDate: m.maintenance_date,
      nextDueDate: m.next_due_date,
      performedBy: m.performed_by,
      description: m.description,
      status: m.status,
      recordedByName: m.recorded_by_name,
      recordedAt: m.recorded_at
    })
  )

  const incidentsRaw = db
    .prepare(
      `SELECT inc.*, u1.full_name AS reported_by_name, u2.full_name AS reviewed_by_name
       FROM equipment_incidents inc
       LEFT JOIN users u1 ON u1.id = inc.reported_by
       LEFT JOIN users u2 ON u2.id = inc.reviewed_by
       WHERE inc.equipment_id = ? ORDER BY inc.reported_date DESC, inc.id DESC`
    )
    .all(id) as unknown as {
    id: number
    equipment_id: number
    reported_date: string
    description: string
    taken_out_of_service: number
    affected_from_date: string | null
    affected_to_date: string | null
    impact_review_status: 'PENDING_REVIEW' | 'NO_IMPACT' | 'RETEST_REQUIRED' | 'CLOSED'
    impact_assessment_notes: string
    reviewed_by_name: string | null
    reviewed_at: string | null
    reported_by_name: string | null
    created_at: string
  }[]

  const incidents: EquipmentIncidentRecord[] = incidentsRaw.map((inc) => {
    const affectedRows = db
      .prepare(
        `SELECT lt.id AS lab_test_id, lt.test_reference, lt.test_type_code, lt.test_date, lt.status,
                p.reference AS project_reference, s.reference AS sample_reference
         FROM lab_test_equipment lte
         JOIN laboratory_tests lt ON lt.id = lte.lab_test_id
         JOIN projects p ON p.id = lt.project_id
         JOIN samples s ON s.id = lt.sample_id
         WHERE lte.equipment_id = ?
           AND (? IS NULL OR lt.test_date IS NULL OR lt.test_date >= ?)
           AND (? IS NULL OR lt.test_date IS NULL OR lt.test_date <= ?)
         ORDER BY lt.id DESC`
      )
      .all(id, inc.affected_from_date, inc.affected_from_date, inc.affected_to_date, inc.affected_to_date) as unknown as {
      lab_test_id: number
      test_reference: string
      test_type_code: string
      test_date: string | null
      status: string
      project_reference: string
      sample_reference: string
    }[]

    return {
      id: inc.id,
      equipmentId: inc.equipment_id,
      reportedDate: inc.reported_date,
      description: inc.description,
      takenOutOfService: inc.taken_out_of_service === 1,
      affectedFromDate: inc.affected_from_date,
      affectedToDate: inc.affected_to_date,
      impactReviewStatus: inc.impact_review_status,
      impactAssessmentNotes: inc.impact_assessment_notes,
      reviewedByName: inc.reviewed_by_name,
      reviewedAt: inc.reviewed_at,
      reportedByName: inc.reported_by_name,
      createdAt: inc.created_at,
      affectedTests: affectedRows.map(
        (a): AffectedLabTestRef => ({
          labTestId: a.lab_test_id,
          testReference: a.test_reference,
          testTypeCode: a.test_type_code,
          testDate: a.test_date,
          status: a.status,
          projectReference: a.project_reference,
          sampleReference: a.sample_reference
        })
      )
    }
  })

  return { ...base, calibrations, verifications, maintenance, incidents }
}

export function createEquipment(db: Db, actor: SessionUser, input: z.input<typeof equipmentCreateSchema>): EquipmentDetail {
  const d = equipmentCreateSchema.parse(input)
  try {
    const id = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO equipment
           (equipment_code, name, category, manufacturer, model, serial_number, location, responsible_user_id,
            date_acquired, commissioning_date, measurement_range, accuracy_spec,
            calibration_interval_days, next_calibration_date, verification_interval_days, next_verification_date,
            maintenance_interval_days, next_maintenance_date, condition, status, restriction_mode,
            operating_instructions_doc_id, applicable_test_types, notes, created_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          d.equipmentCode,
          d.name,
          d.category,
          d.manufacturer,
          d.model,
          d.serialNumber,
          d.location,
          d.responsibleUserId ?? actor.id,
          d.dateAcquired,
          d.commissioningDate,
          d.measurementRange,
          d.accuracySpec,
          d.calibrationIntervalDays,
          d.nextCalibrationDate,
          d.verificationIntervalDays,
          d.nextVerificationDate,
          d.maintenanceIntervalDays,
          d.nextMaintenanceDate,
          d.condition,
          d.status,
          d.restrictionMode,
          d.operatingInstructionsDocId,
          JSON.stringify(d.applicableTestTypes),
          d.notes,
          actor.id
        )
      const eqId = Number(res.lastInsertRowid)
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'EQUIPMENT_REGISTERED',
        entityType: 'equipment',
        entityId: eqId,
        newValue: { equipmentCode: d.equipmentCode, name: d.name, category: d.category, restrictionMode: d.restrictionMode }
      })
      return eqId
    })
    return getEquipment(db, id)
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'Equipment ID/code already exists' })
  }
}

export function updateEquipment(db: Db, actor: SessionUser, input: z.input<typeof equipmentUpdateSchema>): EquipmentDetail {
  const d = equipmentUpdateSchema.parse(input)
  const existing = db.prepare('SELECT equipment_code, name, status, restriction_mode FROM equipment WHERE id = ?').get(d.id) as
    | { equipment_code: string; name: string; status: EquipmentStatus; restriction_mode: EquipmentRestrictionMode }
    | undefined
  if (!existing) throw new AppError('NOT_FOUND', 'Equipment record not found')
  try {
    transaction(db, () => {
      db.prepare(
        `UPDATE equipment SET
           equipment_code=?, name=?, category=?, manufacturer=?, model=?, serial_number=?, location=?, responsible_user_id=?,
           date_acquired=?, commissioning_date=?, measurement_range=?, accuracy_spec=?,
           calibration_interval_days=?, next_calibration_date=?, verification_interval_days=?, next_verification_date=?,
           maintenance_interval_days=?, next_maintenance_date=?, condition=?, status=?, restriction_mode=?,
           operating_instructions_doc_id=?, applicable_test_types=?, notes=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?`
      ).run(
        d.equipmentCode,
        d.name,
        d.category,
        d.manufacturer,
        d.model,
        d.serialNumber,
        d.location,
        d.responsibleUserId,
        d.dateAcquired,
        d.commissioningDate,
        d.measurementRange,
        d.accuracySpec,
        d.calibrationIntervalDays,
        d.nextCalibrationDate,
        d.verificationIntervalDays,
        d.nextVerificationDate,
        d.maintenanceIntervalDays,
        d.nextMaintenanceDate,
        d.condition,
        d.status,
        d.restrictionMode,
        d.operatingInstructionsDocId,
        JSON.stringify(d.applicableTestTypes),
        d.notes,
        d.id
      )
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'EQUIPMENT_UPDATED',
        entityType: 'equipment',
        entityId: d.id,
        previousValue: existing,
        newValue: { equipmentCode: d.equipmentCode, name: d.name, status: d.status, restrictionMode: d.restrictionMode }
      })
    })
    return getEquipment(db, d.id)
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'Equipment ID/code already exists' })
  }
}

export async function addEquipmentCalibration(
  ctx: AppContext,
  actor: SessionUser,
  input: z.input<typeof equipmentCalibrationCreateSchema>,
  certSourcePath?: string
): Promise<EquipmentDetail> {
  const d = equipmentCalibrationCreateSchema.parse(input)
  const eq = ctx.db.prepare('SELECT id, equipment_code, calibration_interval_days, status FROM equipment WHERE id = ?').get(d.equipmentId) as
    | { id: number; equipment_code: string; calibration_interval_days: number | null; status: EquipmentStatus }
    | undefined
  if (!eq) throw new AppError('NOT_FOUND', 'Equipment record not found')

  const stored = certSourcePath ? await storeQmsFile(ctx, 'equipment', certSourcePath) : null
  const computedDue =
    d.dueDate ?? (eq.calibration_interval_days ? addDays(d.calibrationDate, eq.calibration_interval_days) : null)

  try {
    transaction(ctx.db, () => {
      const res = ctx.db
        .prepare(
          `INSERT INTO equipment_calibrations
           (equipment_id, calibration_date, due_date, provider, certificate_number, traceability_notes, uncertainty_notes,
            result, file_name, stored_name, mime_type, size_bytes, sha256, recorded_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          d.equipmentId,
          d.calibrationDate,
          computedDue,
          d.provider,
          d.certificateNumber,
          d.traceabilityNotes,
          d.uncertaintyNotes,
          d.result,
          stored?.fileName ?? null,
          stored?.storedName ?? null,
          stored?.mimeType ?? null,
          stored?.sizeBytes ?? null,
          stored?.sha256 ?? null,
          actor.id
        )

      if (d.result === 'PASS' || d.result === 'PASS_WITH_ADJUSTMENT') {
        const nextStatus: EquipmentStatus = eq.status === 'CALIBRATION_DUE' ? 'IN_SERVICE' : eq.status
        ctx.db
          .prepare(
            `UPDATE equipment
             SET last_calibration_date = ?, next_calibration_date = COALESCE(?, next_calibration_date),
                 status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
             WHERE id = ?`
          )
          .run(d.calibrationDate, computedDue, nextStatus, d.equipmentId)
      } else {
        ctx.db
          .prepare(
            "UPDATE equipment SET status = 'OUT_OF_SERVICE', condition = 'FAULTY', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
          )
          .run(d.equipmentId)
      }

      audit(ctx.db, {
        userId: actor.id,
        username: actor.username,
        action: 'EQUIPMENT_CALIBRATION_RECORDED',
        entityType: 'equipment_calibrations',
        entityId: Number(res.lastInsertRowid),
        newValue: {
          equipmentCode: eq.equipment_code,
          calibrationDate: d.calibrationDate,
          dueDate: computedDue,
          certificateNumber: d.certificateNumber,
          result: d.result,
          hasFile: Boolean(stored)
        }
      })
    })
  } catch (e) {
    if (stored) rmSync(stored.destPath, { force: true })
    throw e
  }
  return getEquipment(ctx.db, d.equipmentId)
}

export async function openEquipmentCalibrationCert(ctx: AppContext, calibrationId: number): Promise<{ path: string; fileName: string }> {
  const row = ctx.db
    .prepare('SELECT stored_name, sha256, file_name FROM equipment_calibrations WHERE id = ?')
    .get(calibrationId) as { stored_name: string | null; sha256: string | null; file_name: string | null } | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Calibration record not found')
  return resolveQmsFile(ctx, 'equipment', row.stored_name, row.sha256, row.file_name)
}

export function addEquipmentVerification(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipmentVerificationCreateSchema>
): EquipmentDetail {
  const d = equipmentVerificationCreateSchema.parse(input)
  const eq = db.prepare('SELECT id, equipment_code, verification_interval_days FROM equipment WHERE id = ?').get(d.equipmentId) as
    | { id: number; equipment_code: string; verification_interval_days: number | null }
    | undefined
  if (!eq) throw new AppError('NOT_FOUND', 'Equipment record not found')
  const computedDue =
    d.nextDueDate ?? (eq.verification_interval_days ? addDays(d.verificationDate, eq.verification_interval_days) : null)

  transaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO equipment_verifications
         (equipment_id, verification_date, next_due_date, method_reference, reference_standard, result, notes, performed_by, recorded_by)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(
        d.equipmentId,
        d.verificationDate,
        computedDue,
        d.methodReference,
        d.referenceStandard,
        d.result,
        d.notes,
        actor.id,
        actor.id
      )
    if (d.result === 'PASS') {
      db.prepare(
        `UPDATE equipment SET last_verification_date = ?, next_verification_date = COALESCE(?, next_verification_date),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`
      ).run(d.verificationDate, computedDue, d.equipmentId)
    }
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'EQUIPMENT_VERIFICATION_RECORDED',
      entityType: 'equipment_verifications',
      entityId: Number(res.lastInsertRowid),
      newValue: { equipmentCode: eq.equipment_code, verificationDate: d.verificationDate, result: d.result }
    })
  })
  return getEquipment(db, d.equipmentId)
}

export function addEquipmentMaintenance(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipmentMaintenanceCreateSchema>
): EquipmentDetail {
  const d = equipmentMaintenanceCreateSchema.parse(input)
  const eq = db.prepare('SELECT id, equipment_code, maintenance_interval_days FROM equipment WHERE id = ?').get(d.equipmentId) as
    | { id: number; equipment_code: string; maintenance_interval_days: number | null }
    | undefined
  if (!eq) throw new AppError('NOT_FOUND', 'Equipment record not found')
  const computedDue =
    d.nextDueDate ?? (eq.maintenance_interval_days ? addDays(d.maintenanceDate, eq.maintenance_interval_days) : null)

  transaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO equipment_maintenance
         (equipment_id, maintenance_type, maintenance_date, next_due_date, performed_by, description, status, recorded_by)
         VALUES (?,?,?,?,?,?,?,?)`
      )
      .run(
        d.equipmentId,
        d.maintenanceType,
        d.maintenanceDate,
        computedDue,
        d.performedBy,
        d.description,
        d.status,
        actor.id
      )
    db.prepare(
      "UPDATE equipment SET next_maintenance_date = COALESCE(?, next_maintenance_date), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
    ).run(computedDue, d.equipmentId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'EQUIPMENT_MAINTENANCE_RECORDED',
      entityType: 'equipment_maintenance',
      entityId: Number(res.lastInsertRowid),
      newValue: { equipmentCode: eq.equipment_code, maintenanceType: d.maintenanceType, status: d.status }
    })
  })
  return getEquipment(db, d.equipmentId)
}

export function reportEquipmentIncident(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipmentIncidentCreateSchema>
): EquipmentDetail {
  const d = equipmentIncidentCreateSchema.parse(input)
  const eq = db.prepare('SELECT id, equipment_code, status FROM equipment WHERE id = ?').get(d.equipmentId) as
    | { id: number; equipment_code: string; status: EquipmentStatus }
    | undefined
  if (!eq) throw new AppError('NOT_FOUND', 'Equipment record not found')

  transaction(db, () => {
    const res = db
      .prepare(
        `INSERT INTO equipment_incidents
         (equipment_id, reported_date, description, taken_out_of_service, affected_from_date, affected_to_date, reported_by)
         VALUES (?,?,?,?,?,?,?)`
      )
      .run(
        d.equipmentId,
        d.reportedDate,
        d.description,
        d.takenOutOfService ? 1 : 0,
        d.affectedFromDate,
        d.affectedToDate,
        actor.id
      )
    if (d.takenOutOfService) {
      db.prepare(
        "UPDATE equipment SET status = 'OUT_OF_SERVICE', condition = 'FAULTY', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
      ).run(d.equipmentId)
    }
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'EQUIPMENT_INCIDENT_REPORTED',
      entityType: 'equipment_incidents',
      entityId: Number(res.lastInsertRowid),
      newValue: { equipmentCode: eq.equipment_code, takenOutOfService: d.takenOutOfService, description: d.description }
    })
  })
  return getEquipment(db, d.equipmentId)
}

export function reviewEquipmentIncident(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipmentIncidentReviewSchema>
): EquipmentDetail {
  const d = equipmentIncidentReviewSchema.parse(input)
  const inc = db.prepare('SELECT id, equipment_id, impact_review_status FROM equipment_incidents WHERE id = ?').get(d.incidentId) as
    | { id: number; equipment_id: number; impact_review_status: string }
    | undefined
  if (!inc) throw new AppError('NOT_FOUND', 'Equipment incident record not found')

  transaction(db, () => {
    db.prepare(
      `UPDATE equipment_incidents
       SET impact_review_status = ?, impact_assessment_notes = ?, reviewed_by = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(d.impactReviewStatus, d.impactAssessmentNotes, actor.id, d.incidentId)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'EQUIPMENT_INCIDENT_IMPACT_REVIEWED',
      entityType: 'equipment_incidents',
      entityId: d.incidentId,
      previousValue: { status: inc.impact_review_status },
      newValue: { status: d.impactReviewStatus },
      reason: d.impactAssessmentNotes
    })
  })
  return getEquipment(db, inc.equipment_id)
}

export function listLabTestEquipment(db: Db, user: SessionUser, labTestId: number): LabTestEquipmentRecord[] {
  const test = db.prepare('SELECT id, project_id FROM laboratory_tests WHERE id = ?').get(labTestId) as
    | { id: number; project_id: number }
    | undefined
  if (!test) throw new AppError('NOT_FOUND', 'Laboratory test not found')
  assertReadProject(db, user, test.project_id)

  const todayIso = new Date().toISOString().slice(0, 10)
  const rows = db
    .prepare(
      `SELECT lte.id AS link_id, lte.lab_test_id, lte.recorded_at, u.full_name AS recorded_by_name,
              e.id AS equipment_id, e.equipment_code, e.name, e.category, e.status, e.restriction_mode,
              e.next_calibration_date, e.next_verification_date, e.calibration_interval_days
       FROM lab_test_equipment lte
       JOIN equipment e ON e.id = lte.equipment_id
       LEFT JOIN users u ON u.id = lte.recorded_by
       WHERE lte.lab_test_id = ?
       ORDER BY e.equipment_code`
    )
    .all(labTestId) as unknown as {
    link_id: number
    lab_test_id: number
    recorded_at: string
    recorded_by_name: string | null
    equipment_id: number
    equipment_code: string
    name: string
    category: EquipmentCategory
    status: EquipmentStatus
    restriction_mode: EquipmentRestrictionMode
    next_calibration_date: string | null
    next_verification_date: string | null
    calibration_interval_days: number | null
  }[]

  return rows.map((r) => {
    const calCertCount = (
      db
        .prepare("SELECT COUNT(*) AS c FROM equipment_calibrations WHERE equipment_id = ? AND result IN ('PASS','PASS_WITH_ADJUSTMENT')")
        .get(r.equipment_id) as { c: number }
    ).c
    const ev = evaluateEquipmentCompliance(r, todayIso, calCertCount > 0)
    return {
      linkId: r.link_id,
      labTestId: r.lab_test_id,
      equipmentId: r.equipment_id,
      equipmentCode: r.equipment_code,
      name: r.name,
      category: r.category,
      status: r.status,
      restrictionMode: r.restriction_mode,
      nextCalibrationDate: r.next_calibration_date,
      nextVerificationDate: r.next_verification_date,
      complianceFlag: ev.complianceFlag,
      warnings: ev.warnings,
      recordedByName: r.recorded_by_name,
      recordedAt: r.recorded_at
    }
  })
}

function isBlockingComplianceFlag(flag: EquipmentComplianceFlag, mode: EquipmentRestrictionMode): boolean {
  if (flag === 'OUT_OF_SERVICE' || flag === 'RETIRED') return true
  if (mode === 'BLOCK' && (flag === 'CALIBRATION_EXPIRED' || flag === 'VERIFICATION_EXPIRED' || flag === 'MISSING_CERTIFICATE')) {
    return true
  }
  return false
}

export function assignEquipmentToLabTest(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labTestEquipmentSchema>
): { items: LabTestEquipmentRecord[]; warnings: string[] } {
  const d = labTestEquipmentSchema.parse(input)
  const test = db.prepare('SELECT id, project_id, status FROM laboratory_tests WHERE id = ?').get(d.labTestId) as
    | { id: number; project_id: number; status: string }
    | undefined
  if (!test) throw new AppError('NOT_FOUND', 'Laboratory test not found')
  assertWriteProject(db, actor, test.project_id, 'measurements.enter')
  if (test.status !== 'DRAFT' && test.status !== 'CORRECTION_REQUESTED') {
    throw new AppError('CONFLICT', `Cannot modify assigned equipment when test is ${test.status}`)
  }

  const eq = db
    .prepare(
      'SELECT id, equipment_code, name, status, restriction_mode, next_calibration_date, next_verification_date, calibration_interval_days FROM equipment WHERE id = ?'
    )
    .get(d.equipmentId) as
    | {
        id: number
        equipment_code: string
        name: string
        status: EquipmentStatus
        restriction_mode: EquipmentRestrictionMode
        next_calibration_date: string | null
        next_verification_date: string | null
        calibration_interval_days: number | null
      }
    | undefined
  if (!eq) throw new AppError('NOT_FOUND', 'Equipment record not found')

  const todayIso = new Date().toISOString().slice(0, 10)
  const calCertCount = (
    db
      .prepare("SELECT COUNT(*) AS c FROM equipment_calibrations WHERE equipment_id = ? AND result IN ('PASS','PASS_WITH_ADJUSTMENT')")
      .get(eq.id) as { c: number }
  ).c
  const ev = evaluateEquipmentCompliance(eq, todayIso, calCertCount > 0)
  if (isBlockingComplianceFlag(ev.complianceFlag, eq.restriction_mode)) {
    throw new AppError(
      'CONFLICT',
      `Equipment ${eq.equipment_code} (${eq.name}) cannot be assigned: ${ev.warnings.join('; ')}`
    )
  }

  try {
    transaction(db, () => {
      db.prepare('INSERT INTO lab_test_equipment (lab_test_id, equipment_id, recorded_by) VALUES (?,?,?)').run(
        d.labTestId,
        d.equipmentId,
        actor.id
      )
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'LAB_TEST_EQUIPMENT_ASSIGNED',
        entityType: 'lab_test_equipment',
        entityId: d.labTestId,
        projectId: test.project_id,
        testId: d.labTestId,
        newValue: { equipmentCode: eq.equipment_code, complianceFlag: ev.complianceFlag, warnings: ev.warnings }
      })
    })
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'This equipment is already assigned to the test' })
  }

  return { items: listLabTestEquipment(db, actor, d.labTestId), warnings: ev.warnings }
}

export function removeEquipmentFromLabTest(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labTestEquipmentSchema>
): LabTestEquipmentRecord[] {
  const d = labTestEquipmentSchema.parse(input)
  const test = db.prepare('SELECT id, project_id, status FROM laboratory_tests WHERE id = ?').get(d.labTestId) as
    | { id: number; project_id: number; status: string }
    | undefined
  if (!test) throw new AppError('NOT_FOUND', 'Laboratory test not found')
  assertWriteProject(db, actor, test.project_id, 'measurements.enter')
  if (test.status !== 'DRAFT' && test.status !== 'CORRECTION_REQUESTED') {
    throw new AppError('CONFLICT', `Cannot modify assigned equipment when test is ${test.status}`)
  }
  transaction(db, () => {
    db.prepare('DELETE FROM lab_test_equipment WHERE lab_test_id = ? AND equipment_id = ?').run(d.labTestId, d.equipmentId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_TEST_EQUIPMENT_REMOVED',
      entityType: 'lab_test_equipment',
      entityId: d.labTestId,
      projectId: test.project_id,
      testId: d.labTestId,
      newValue: { equipmentId: d.equipmentId }
    })
  })
  return listLabTestEquipment(db, actor, d.labTestId)
}

export function assertLabTestEquipmentEligible(db: Db, labTestId: number): void {
  const todayIso = new Date().toISOString().slice(0, 10)
  const rows = db
    .prepare(
      `SELECT e.id, e.equipment_code, e.name, e.status, e.restriction_mode, e.next_calibration_date, e.next_verification_date, e.calibration_interval_days
       FROM lab_test_equipment lte
       JOIN equipment e ON e.id = lte.equipment_id
       WHERE lte.lab_test_id = ?`
    )
    .all(labTestId) as unknown as {
    id: number
    equipment_code: string
    name: string
    status: EquipmentStatus
    restriction_mode: EquipmentRestrictionMode
    next_calibration_date: string | null
    next_verification_date: string | null
    calibration_interval_days: number | null
  }[]

  for (const eq of rows) {
    const calCertCount = (
      db
        .prepare("SELECT COUNT(*) AS c FROM equipment_calibrations WHERE equipment_id = ? AND result IN ('PASS','PASS_WITH_ADJUSTMENT')")
        .get(eq.id) as { c: number }
    ).c
    const ev = evaluateEquipmentCompliance(eq, todayIso, calCertCount > 0)
    if (isBlockingComplianceFlag(ev.complianceFlag, eq.restriction_mode)) {
      throw new AppError(
        'VALIDATION',
        `Cannot submit test with restricted equipment ${eq.equipment_code} (${eq.name}): ${ev.warnings.join('; ')}`
      )
    }
  }
}
