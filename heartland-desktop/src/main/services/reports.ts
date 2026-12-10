import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../context'
import { transaction, type Db } from '../db/database'
import type { ReportKind, ReportRecord, ReportRevisionRecord, ReportRevisionStatus } from '@shared/reports'
import type { FdtRawInput } from '@shared/field'
import type { CubeCrushingRawInput } from '@shared/lab'
import { reportGenerateSchema, reportIssueSchema, reportListSchema } from '@shared/schemas-reports'
import type { SessionUser } from '@shared/types'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, projectScope } from './access'
import { audit } from './audit'
import { requirePermission } from './permissions'
import { getSettings } from './settings'
import { lookupUserSignature } from './users'
import { getProject } from './projects'
import { listBoreholes, listLocations } from './sitedata'
import { listSamples } from './samples'
import { getLabTest, listLabTests } from './labTests'
import { getFieldTest, listFieldTests } from './fieldTests'
import { getProjectAnalysis } from './analysis'
import { getApprovalHistory } from './qa'
import { listAttachments } from './attachments'
import { syncWorkflowOnReportChangeInTx } from './workflow'
import { enqueueSyncEvent } from './sync'
import { buildCoarseAggregateCertificateData, type CoarseAggregateCertificateData } from '../reports/coarseAggregateCertificate'
import { buildFineAggregateCertificateData, type FineAggregateCertificateData } from '../reports/fineAggregateCertificate'
import { buildSoilSummaryData, type SoilSummaryData } from '../reports/soilSummary'
import { getEngineeringAnalysisReportData } from './engineeringAnalysis'
import type { EngineeringAnalysisReportPayload } from '@shared/engineeringAnalysis'
import { renderEngineeringAnalysisPdf } from '../reports/engineeringAnalysisReport'
import {
  renderCoarseAggregateCertificatePdf,
  renderConcreteCubeCertificatePdf,
  renderConsolidatedProjectPdf,
  renderFdtCertificatePdf,
  renderFineAggregateCertificatePdf,
  renderIndividualFieldPdf,
  renderIndividualLabPdf,
  renderSoilSummaryPdf,
  type ReportSignOff
} from '../reports/pdfEngine'

const sha256Buf = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex')

interface ReportRow {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  report_kind: ReportKind
  target_id: number | null
  report_reference: string
  title: string
  created_at: string
}

interface RevRow {
  id: number
  report_id: number
  revision_no: number
  status: ReportRevisionStatus
  file_name: string
  stored_name: string
  size_bytes: number
  sha256: string
  prepared_by_name: string
  checked_by_name: string
  approved_by_name: string
  notes: string
  generated_by_name: string | null
  generated_at: string
  issued_by_name: string | null
  issued_at: string | null
}

const toRev = (r: RevRow): ReportRevisionRecord => ({
  id: r.id,
  reportId: r.report_id,
  revisionNo: r.revision_no,
  status: r.status,
  fileName: r.file_name,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  preparedByName: r.prepared_by_name,
  checkedByName: r.checked_by_name,
  approvedByName: r.approved_by_name,
  notes: r.notes,
  generatedByName: r.generated_by_name,
  generatedAt: r.generated_at,
  issuedByName: r.issued_by_name,
  issuedAt: r.issued_at
})

export function listReports(
  db: Db,
  user: SessionUser,
  input: z.input<typeof reportListSchema> = {}
): ReportRecord[] {
  const f = reportListSchema.parse(input)
  const scope = projectScope(user)
  const where = [scope.sql]
  const params: (string | number)[] = [...scope.params]

  if (f.projectId) {
    assertReadProject(db, user, f.projectId)
    where.push('r.project_id = ?')
    params.push(f.projectId)
  }

  const rows = db
    .prepare(
      `SELECT r.*, p.reference AS project_reference, p.name AS project_name
       FROM reports r JOIN projects p ON p.id = r.project_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.id DESC`
    )
    .all(...params) as unknown as ReportRow[]

  if (rows.length === 0) return []

  const ids = rows.map((r) => r.id)
  const placeholders = ids.map(() => '?').join(',')
  const revRows = db
    .prepare(
      `SELECT rr.*, ug.full_name AS generated_by_name, ui.full_name AS issued_by_name
       FROM report_revisions rr
       LEFT JOIN users ug ON ug.id = rr.generated_by
       LEFT JOIN users ui ON ui.id = rr.issued_by
       WHERE rr.report_id IN (${placeholders})
       ORDER BY rr.revision_no DESC`
    )
    .all(...ids) as unknown as RevRow[]

  const byReport = new Map<number, ReportRevisionRecord[]>()
  for (const rev of revRows) {
    const list = byReport.get(rev.report_id) ?? []
    list.push(toRev(rev))
    byReport.set(rev.report_id, list)
  }

  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    projectReference: r.project_reference,
    projectName: r.project_name,
    reportKind: r.report_kind,
    targetId: r.target_id,
    reportReference: r.report_reference,
    title: r.title,
    createdAt: r.created_at,
    revisions: byReport.get(r.id) ?? []
  }))
}

function nextReportReference(db: Db, projectId: number): string {
  const n = (db.prepare('SELECT COUNT(*) AS c FROM reports WHERE project_id = ?').get(projectId) as { c: number }).c
  for (let i = n + 1; ; i++) {
    const ref = `RPT-${String(i).padStart(4, '0')}`
    if (!db.prepare('SELECT 1 FROM reports WHERE project_id = ? AND report_reference = ?').get(projectId, ref)) return ref
  }
}

function loadClientAndSampleMeta(db: Db, clientId: number, sampleId?: number) {
  const clientRow = db
    .prepare('SELECT address, phone, email FROM clients WHERE id = ?')
    .get(clientId) as { address: string; phone: string; email: string } | undefined

  const sampleRow = sampleId
    ? (db
        .prepare(
          `SELECT s.received_at, s.date_sampled, u.full_name AS sampled_by_name
           FROM samples s LEFT JOIN users u ON u.id = s.sampled_by_id
           WHERE s.id = ?`
        )
        .get(sampleId) as { received_at: string | null; date_sampled: string | null; sampled_by_name: string | null } | undefined)
    : undefined

  return {
    clientAddress: clientRow?.address?.trim() ?? '',
    clientContact: [clientRow?.phone?.trim(), clientRow?.email?.trim()].filter(Boolean).join(' / '),
    sampleReceivedAt: sampleRow?.received_at ?? sampleRow?.date_sampled ?? null,
    sampleSampledBy: sampleRow?.sampled_by_name ?? null
  }
}

export async function generateReport(
  ctx: AppContext,
  actor: SessionUser,
  input: z.input<typeof reportGenerateSchema>
): Promise<ReportRecord> {
  requirePermission(actor, 'reports.generate')
  const d = reportGenerateSchema.parse(input)
  const db = ctx.db
  assertReadProject(db, actor, d.projectId)

  const project = getProject(db, actor, d.projectId)
  const settings = getSettings(db)
  const reportDate = new Date().toISOString().slice(0, 10)

  let defaultTitle = ''
  let preparedBy = actor.fullName
  let checkedBy = project.consultingEngineerName ?? ''
  let approvedBy = ''
  let coarseAggregateCertificate: {
    data: CoarseAggregateCertificateData
    clientAddress: string
    clientContact: string
  } | null = null
  let fineAggregateCertificate: {
    data: FineAggregateCertificateData
    clientAddress: string
    clientContact: string
  } | null = null
  let soilSummary: {
    data: SoilSummaryData
    clientAddress: string
    clientContact: string
  } | null = null
  let engineeringAnalysisReport: {
    data: EngineeringAnalysisReportPayload
    clientAddress: string
    clientContact: string
  } | null = null

  if (d.reportKind === 'INDIVIDUAL_LAB') {
    if (!d.targetId) throw new AppError('VALIDATION', 'Select a laboratory test for an individual lab report')
    const test = getLabTest(db, actor, d.targetId)
    if (test.projectId !== d.projectId) throw new AppError('VALIDATION', 'Selected test does not belong to this project')
    if (!test.resultsHistory.some((r) => r.isCurrent)) {
      throw new AppError('VALIDATION', 'Calculate test results before generating a report')
    }
    const hist = getApprovalHistory(db, actor, { testCategory: 'LAB', testId: test.id })
    const rawCube =
      test.testTypeCode === 'CUBE_CRUSHING'
        ? (test.measurements[0]?.rawInput as CubeCrushingRawInput | undefined)
        : undefined
    preparedBy = rawCube?.preparedBy?.trim() || test.technicianName || actor.fullName
    checkedBy =
      rawCube?.reviewedBy?.trim() ||
      hist.find((h) => h.action === 'REVIEW_STARTED' || h.action === 'APPROVED')?.actedByName ||
      project.consultingEngineerName ||
      ''
    approvedBy =
      rawCube?.approvedBy?.trim() ||
      hist.find((h) => h.action === 'APPROVED' || h.action === 'RELEASED')?.actedByName ||
      ''
    defaultTitle =
      test.testTypeCode === 'CUBE_CRUSHING'
        ? `${rawCube?.certificateNo?.trim() || test.testReference} — Concrete Cube Test Certificate`
        : `${test.testReference} — ${test.testTypeName}`
  } else if (d.reportKind === 'INDIVIDUAL_FIELD') {
    if (!d.targetId) throw new AppError('VALIDATION', 'Select a field investigation for an individual field report')
    const test = getFieldTest(db, actor, d.targetId)
    if (test.projectId !== d.projectId) throw new AppError('VALIDATION', 'Selected investigation does not belong to this project')
    if (!test.resultsHistory.some((r) => r.isCurrent)) {
      throw new AppError('VALIDATION', 'Calculate field results before generating a report')
    }
    const hist = getApprovalHistory(db, actor, { testCategory: 'FIELD', testId: test.id })
    const rawFdt =
      test.testTypeCode === 'FDT' ? (test.measurements[0]?.rawInput as FdtRawInput | undefined) : undefined
    preparedBy = rawFdt?.preparedBy?.trim() || test.technicianName || actor.fullName
    checkedBy =
      rawFdt?.reviewedBy?.trim() ||
      hist.find((h) => h.action === 'REVIEW_STARTED' || h.action === 'APPROVED')?.actedByName ||
      project.consultingEngineerName ||
      ''
    approvedBy =
      rawFdt?.approvedBy?.trim() ||
      hist.find((h) => h.action === 'APPROVED' || h.action === 'RELEASED')?.actedByName ||
      ''
    defaultTitle =
      test.testTypeCode === 'FDT'
        ? `${rawFdt?.certificateNo?.trim() || rawFdt?.labRefNo?.trim() || test.testReference} — Field Density Test (FDT) Certificate`
        : `${test.testReference} — ${test.testTypeName}`
  } else if (d.reportKind === 'COARSE_AGGREGATE_CERTIFICATE') {
    const approvedStatuses = new Set(['APPROVED', 'RELEASED'])
    const candidates = listLabTests(db, actor, { projectId: d.projectId })
      .filter((test) => test.hasCurrentResult && approvedStatuses.has(test.status))
      .map((test) => getLabTest(db, actor, test.id))
    const data = buildCoarseAggregateCertificateData(candidates, listSamples(db, actor, { projectId: d.projectId }))
    const selectedTests = data.samples.flatMap((sample) => Object.values(sample.tests))
    if (selectedTests.length === 0) {
      throw new AppError('VALIDATION', 'No QA-approved coarse aggregate results are available for this project')
    }

    coarseAggregateCertificate = {
      data,
      ...loadClientAndSampleMeta(db, project.clientId)
    }
    const approvals = selectedTests
      .flatMap((test) => getApprovalHistory(db, actor, { testCategory: 'LAB', testId: test.id }))
      .filter((approval) => approval.action === 'APPROVED' || approval.action === 'RELEASED')
      .sort((a, b) => b.actedAt.localeCompare(a.actedAt))
    preparedBy = selectedTests[0]?.technicianName || actor.fullName
    checkedBy = project.consultingEngineerName ?? ''
    approvedBy = approvals[0]?.actedByName ?? ''
    defaultTitle = `${project.reference} — Coarse Aggregate Test Certificate`
  } else if (d.reportKind === 'FINE_AGGREGATE_CERTIFICATE') {
    const approvedStatuses = new Set(['APPROVED', 'RELEASED'])
    const candidates = listLabTests(db, actor, { projectId: d.projectId })
      .filter((test) => test.hasCurrentResult && approvedStatuses.has(test.status))
      .map((test) => getLabTest(db, actor, test.id))
    const data = buildFineAggregateCertificateData(candidates, listSamples(db, actor, { projectId: d.projectId }))
    const selectedTests = data.samples.flatMap((sample) => Object.values(sample.tests))
    if (selectedTests.length === 0) {
      throw new AppError('VALIDATION', 'No QA-approved fine aggregate results are available for this project')
    }

    fineAggregateCertificate = {
      data,
      ...loadClientAndSampleMeta(db, project.clientId)
    }
    const approvals = selectedTests
      .flatMap((test) => getApprovalHistory(db, actor, { testCategory: 'LAB', testId: test.id }))
      .filter((approval) => approval.action === 'APPROVED' || approval.action === 'RELEASED')
      .sort((a, b) => b.actedAt.localeCompare(a.actedAt))
    preparedBy = selectedTests[0]?.technicianName || actor.fullName
    checkedBy = project.consultingEngineerName ?? ''
    approvedBy = approvals[0]?.actedByName ?? ''
    defaultTitle = `${project.reference} — Fine Aggregate Test Certificate`
  } else if (d.reportKind === 'SOIL_SUMMARY') {
    const approvedStatuses = new Set(['APPROVED', 'RELEASED'])
    const candidates = listLabTests(db, actor, { projectId: d.projectId })
      .filter((test) => test.hasCurrentResult && approvedStatuses.has(test.status))
      .map((test) => getLabTest(db, actor, test.id))
    const data = buildSoilSummaryData(candidates, listSamples(db, actor, { projectId: d.projectId }))
    const selectedTests = data.samples.flatMap((sample) => Object.values(sample.tests))
    if (selectedTests.length === 0) {
      throw new AppError('VALIDATION', 'No QA-approved soil laboratory results are available for this project')
    }

    soilSummary = {
      data,
      ...loadClientAndSampleMeta(db, project.clientId)
    }
    const approvals = selectedTests
      .flatMap((test) => getApprovalHistory(db, actor, { testCategory: 'LAB', testId: test.id }))
      .filter((approval) => approval.action === 'APPROVED' || approval.action === 'RELEASED')
      .sort((a, b) => b.actedAt.localeCompare(a.actedAt))
    preparedBy = selectedTests[0]?.technicianName || actor.fullName
    checkedBy = project.consultingEngineerName ?? ''
    approvedBy = approvals[0]?.actedByName ?? ''
    defaultTitle = `${d.certificateNo?.trim() || project.reference} — Soil Test Report`
  } else if (d.reportKind === 'ENGINEERING_ANALYSIS') {
    const data = getEngineeringAnalysisReportData(db, actor, {
      projectId: d.projectId,
      approvedOnly: d.approvedOnly,
      specificationSetId: d.specificationSetId ?? null,
      assessmentId: d.assessmentId ?? null
    })
    const totalAnalyzedTests = data.materialSummaries
      .filter((c) => c.category !== 'ROAD_MATERIALS')
      .reduce((acc, c) => acc + c.testCount, 0)
    if (totalAnalyzedTests === 0 && !data.selectedAssessment) {
      throw new AppError(
        'VALIDATION',
        'No calculated test results or engineering assessments are available to generate an Engineering Analysis report'
      )
    }

    engineeringAnalysisReport = {
      data,
      ...loadClientAndSampleMeta(db, project.clientId)
    }
    preparedBy = data.selectedAssessment?.preparedByName?.trim() || actor.fullName
    checkedBy = data.selectedAssessment?.reviewedByName?.trim() || project.consultingEngineerName || ''
    approvedBy = data.selectedAssessment?.approvedByName?.trim() || ''
    defaultTitle = `${d.certificateNo?.trim() || project.reference} — Engineering Analysis & Technical Assessment Report`
  } else {
    const isApproved = (s: string) => s === 'APPROVED' || s === 'RELEASED'
    const labApprovals = listLabTests(db, actor, { projectId: d.projectId })
      .filter((t) => t.hasCurrentResult && (!d.approvedOnly || isApproved(t.status)))
      .flatMap((t) => getApprovalHistory(db, actor, { testCategory: 'LAB', testId: t.id }))
      .filter((a) => a.action === 'APPROVED' || a.action === 'RELEASED')
      .sort((a, b) => b.actedAt.localeCompare(a.actedAt))
    approvedBy = labApprovals[0]?.actedByName ?? ''
    defaultTitle = `${d.certificateNo?.trim() || project.reference} — Project Test Report`
  }

  // Determine report row & next revision number before rendering PDF so header stamps match DB row
  const existing = db
    .prepare(
      `SELECT id, report_reference, title FROM reports
       WHERE project_id = ? AND report_kind = ? AND ((? IS NULL AND target_id IS NULL) OR target_id = ?)`
    )
    .get(d.projectId, d.reportKind, d.targetId ?? null, d.targetId ?? null) as
    | { id: number; report_reference: string; title: string }
    | undefined

  const reportRef = existing?.report_reference ?? nextReportReference(db, d.projectId)
  const reportTitle = d.title || existing?.title || defaultTitle
  const nextRev = existing
    ? (
        db.prepare('SELECT COALESCE(MAX(revision_no), 0) AS m FROM report_revisions WHERE report_id = ?').get(existing.id) as {
          m: number
        }
      ).m + 1
    : 1

  const prepProfile = lookupUserSignature(db, { fullName: preparedBy })
  const chkProfile = lookupUserSignature(db, { fullName: checkedBy })
  const appProfile = lookupUserSignature(db, { fullName: approvedBy })

  const signOff: ReportSignOff = {
    reportReference: reportRef,
    revisionNo: nextRev,
    statusLabel: 'DRAFT',
    reportDate,
    preparedBy,
    checkedBy,
    approvedBy,
    notes: d.notes,
    preparedBySignature: prepProfile.signatureDataUrl,
    checkedBySignature: chkProfile.signatureDataUrl,
    approvedBySignature: appProfile.signatureDataUrl,
    approvedByStamp: appProfile.stampDataUrl,
    laboratoryStamp: settings.laboratoryStampDataUrl || null
  }

  let pdfBuffer: Buffer
  if (d.reportKind === 'INDIVIDUAL_LAB') {
    const test = getLabTest(db, actor, d.targetId!)
    const meta = loadClientAndSampleMeta(db, project.clientId, test.sampleId)
    const sampleRecord = listSamples(db, actor, { projectId: d.projectId }).find((s) => s.id === test.sampleId)
    pdfBuffer = await renderIndividualLabPdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: meta.clientAddress,
      clientContact: meta.clientContact,
      sampleReference: test.sampleReference,
      sampleRecord,
      sampleReceivedAt: meta.sampleReceivedAt,
      sampleSampledBy: meta.sampleSampledBy,
      certificateNo: d.certificateNo,
      testMethod: d.testMethod,
      quantityReceived: d.quantityReceived,
      sampler: d.sampler,
      sampleReceptionDate: d.sampleReceptionDate || null,
      test,
      signOff
    })
  } else if (d.reportKind === 'INDIVIDUAL_FIELD') {
    const test = getFieldTest(db, actor, d.targetId!)
    const meta = loadClientAndSampleMeta(db, project.clientId)
    pdfBuffer = await renderIndividualFieldPdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: meta.clientAddress,
      clientContact: meta.clientContact,
      test,
      signOff
    })
  } else if (d.reportKind === 'COARSE_AGGREGATE_CERTIFICATE') {
    if (!coarseAggregateCertificate) {
      throw new AppError('INTERNAL', 'Coarse aggregate certificate data was not prepared')
    }
    pdfBuffer = await renderCoarseAggregateCertificatePdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: coarseAggregateCertificate.clientAddress,
      clientContact: coarseAggregateCertificate.clientContact,
      data: coarseAggregateCertificate.data,
      signOff
    })
  } else if (d.reportKind === 'FINE_AGGREGATE_CERTIFICATE') {
    if (!fineAggregateCertificate) {
      throw new AppError('INTERNAL', 'Fine aggregate certificate data was not prepared')
    }
    pdfBuffer = await renderFineAggregateCertificatePdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: fineAggregateCertificate.clientAddress,
      clientContact: fineAggregateCertificate.clientContact,
      data: fineAggregateCertificate.data,
      signOff
    })
  } else if (d.reportKind === 'SOIL_SUMMARY') {
    if (!soilSummary) {
      throw new AppError('INTERNAL', 'Soil summary data was not prepared')
    }
    pdfBuffer = await renderSoilSummaryPdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: soilSummary.clientAddress,
      clientContact: soilSummary.clientContact,
      certificateNo: d.certificateNo,
      testMethod: d.testMethod,
      quantityReceived: d.quantityReceived,
      sampler: d.sampler,
      sampleReceptionDate: d.sampleReceptionDate || null,
      data: soilSummary.data,
      signOff
    })
  } else if (d.reportKind === 'ENGINEERING_ANALYSIS') {
    if (!engineeringAnalysisReport) {
      throw new AppError('INTERNAL', 'Engineering analysis report data was not prepared')
    }
    pdfBuffer = await renderEngineeringAnalysisPdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: engineeringAnalysisReport.clientAddress,
      clientContact: engineeringAnalysisReport.clientContact,
      data: engineeringAnalysisReport.data,
      signOff
    })
  } else {
    const locations = listLocations(db, actor, { projectId: d.projectId })
    const boreholes = listBoreholes(db, actor, { projectId: d.projectId })
    const samples = listSamples(db, actor, { projectId: d.projectId })
    const analysis = getProjectAnalysis(db, actor, d.projectId, { approvedOnly: d.approvedOnly })
    const meta = loadClientAndSampleMeta(db, project.clientId)
    const isApproved = (s: string) => s === 'APPROVED' || s === 'RELEASED'
    const labSummaries = listLabTests(db, actor, { projectId: d.projectId }).filter(
      (t) => t.hasCurrentResult && (!d.approvedOnly || isApproved(t.status))
    )
    const fieldSummaries = listFieldTests(db, actor, { projectId: d.projectId }).filter(
      (t) => t.hasCurrentResult && (!d.approvedOnly || isApproved(t.status))
    )
    const labTests = labSummaries.map((t) => getLabTest(db, actor, t.id))
    const fieldTests = fieldSummaries.map((t) => getFieldTest(db, actor, t.id))
    const attachments = listAttachments(db, actor, { projectId: d.projectId })
    const approvalRows = db
      .prepare(
        `SELECT a.test_category, a.test_id, a.action, a.to_status, a.comments, u.full_name AS acted_by_name, a.acted_at
         FROM approvals a JOIN users u ON u.id = a.acted_by
         WHERE a.project_id = ?
         ORDER BY a.id DESC LIMIT 100`
      )
      .all(d.projectId) as unknown as {
        test_category: string
        test_id: number
        action: string
        to_status: string
        comments: string
        acted_by_name: string
        acted_at: string
      }[]

    pdfBuffer = await renderConsolidatedProjectPdf({
      settings,
      project,
      clientName: project.clientName,
      clientAddress: meta.clientAddress,
      clientContact: meta.clientContact,
      certificateNo: d.certificateNo,
      testMethod: d.testMethod,
      quantityReceived: d.quantityReceived,
      sampler: d.sampler,
      sampleReceptionDate: d.sampleReceptionDate || null,
      locations,
      boreholes,
      samples,
      analysis,
      labTests,
      fieldTests,
      attachments,
      qaApprovals: approvalRows.map((a) => ({
        testCategory: a.test_category,
        testId: a.test_id,
        action: a.action,
        toStatus: a.to_status,
        comments: a.comments,
        actedByName: a.acted_by_name,
        actedAt: a.acted_at
      })),
      approvedOnly: d.approvedOnly,
      signOff
    })
  }

  const projectReportDir = join(ctx.reportsDir, `project-${d.projectId}`)
  mkdirSync(projectReportDir, { recursive: true })
  const safeRef = reportRef.replace(/[^a-zA-Z0-9._-]/g, '_')
  const fileName = `${safeRef}-rev${nextRev}.pdf`
  const storedName = `${randomBytes(8).toString('hex')}.pdf`
  const dest = join(projectReportDir, storedName)
  writeFileSync(dest, pdfBuffer)

  const sha = sha256Buf(pdfBuffer)
  const sizeBytes = pdfBuffer.length

  let reportId: number
  try {
    reportId = transaction(db, () => {
      let rid = existing?.id
      if (!rid) {
        rid = Number(
          db
            .prepare(
              `INSERT INTO reports (project_id, report_kind, target_id, report_reference, title, created_by)
               VALUES (?, ?, ?, ?, ?, ?)`
            )
            .run(d.projectId, d.reportKind, d.targetId ?? null, reportRef, reportTitle, actor.id).lastInsertRowid
        )
      }
      const revId = Number(
        db
          .prepare(
            `INSERT INTO report_revisions
             (report_id, revision_no, status, file_name, stored_name, size_bytes, sha256,
              prepared_by_name, checked_by_name, approved_by_name, notes, generated_by)
             VALUES (?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(rid, nextRev, fileName, storedName, sizeBytes, sha, preparedBy, checkedBy, approvedBy, d.notes, actor.id)
          .lastInsertRowid
      )
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'REPORT_GENERATED',
        entityType: 'report_revisions',
        entityId: revId,
        projectId: d.projectId,
        newValue: { reportReference: reportRef, revisionNo: nextRev, reportKind: d.reportKind, approvedOnly: d.approvedOnly, fileName, sha256: sha }
      })
      if (d.reportKind === 'CONSOLIDATED_PROJECT') {
        syncWorkflowOnReportChangeInTx(db, actor, d.projectId, rid, false)
      }
      enqueueSyncEvent(db, {
        organizationId: actor.organizationId ?? 1,
        laboratoryId: actor.laboratoryId ?? 1,
        projectId: d.projectId,
        entityType: 'reports',
        entityId: rid,
        operation: 'CREATE',
        payload: { reportReference: reportRef, revisionNo: nextRev, reportKind: d.reportKind },
        userId: actor.id
      })
      return rid
    })
  } catch (e) {
    rmSync(dest, { force: true })
    throw e
  }

  return listReports(db, actor, { projectId: d.projectId }).find((r) => r.id === reportId)!
}

export function issueReportRevision(
  ctx: AppContext,
  actor: SessionUser,
  input: z.input<typeof reportIssueSchema>
): ReportRecord {
  requirePermission(actor, 'reports.approve')
  const d = reportIssueSchema.parse(input)
  const db = ctx.db

  const row = db
    .prepare(
      `SELECT rr.id, rr.report_id, rr.revision_no, rr.status, rr.stored_name, rr.sha256, r.project_id, r.report_reference, r.report_kind
       FROM report_revisions rr JOIN reports r ON r.id = rr.report_id
       WHERE rr.id = ?`
    )
    .get(d.revisionId) as
    | {
        id: number
        report_id: number
        revision_no: number
        status: ReportRevisionStatus
        stored_name: string
        sha256: string
        project_id: number
        report_reference: string
        report_kind: ReportKind
      }
    | undefined

  if (!row) throw new AppError('NOT_FOUND', 'Report revision not found')
  assertReadProject(db, actor, row.project_id)
  if (row.status !== 'DRAFT') {
    throw new AppError('CONFLICT', `Only DRAFT revisions can be issued (current status: ${row.status})`)
  }

  const path = join(ctx.reportsDir, `project-${row.project_id}`, row.stored_name)
  if (!existsSync(path)) throw new AppError('NOT_FOUND', 'Report PDF file is missing from disk')
  if (sha256Buf(readFileSync(path)) !== row.sha256) {
    throw new AppError('INTERNAL', 'Integrity check failed: report PDF on disk was modified')
  }

  transaction(db, () => {
    db.prepare("UPDATE report_revisions SET status = 'SUPERSEDED' WHERE report_id = ? AND status = 'ISSUED'").run(
      row.report_id
    )
    db.prepare(
      `UPDATE report_revisions
       SET status = 'ISSUED',
           approved_by_name = ?,
           notes = CASE WHEN ? <> '' THEN ? ELSE notes END,
           issued_by = ?,
           issued_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(actor.fullName, d.notes, d.notes, actor.id, row.id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'REPORT_ISSUED',
      entityType: 'report_revisions',
      entityId: row.id,
      projectId: row.project_id,
      newValue: { reportReference: row.report_reference, revisionNo: row.revision_no, status: 'ISSUED' },
      reason: d.notes || undefined
    })
    if (row.report_kind === 'CONSOLIDATED_PROJECT') {
      syncWorkflowOnReportChangeInTx(db, actor, row.project_id, row.report_id, true)
    }
    enqueueSyncEvent(db, {
      organizationId: actor.organizationId ?? 1,
      laboratoryId: actor.laboratoryId ?? 1,
      projectId: row.project_id,
      entityType: 'report_revisions',
      entityId: row.id,
      operation: 'TRANSITION',
      payload: { reportReference: row.report_reference, revisionNo: row.revision_no, status: 'ISSUED' },
      userId: actor.id
    })
  })

  return listReports(db, actor, { projectId: row.project_id }).find((r) => r.id === row.report_id)!
}

export function resolveReportFile(
  ctx: AppContext,
  user: SessionUser,
  revisionId: number
): { path: string; fileName: string } {
  const row = ctx.db
    .prepare(
      `SELECT rr.file_name, rr.stored_name, rr.sha256, r.project_id
       FROM report_revisions rr JOIN reports r ON r.id = rr.report_id
       WHERE rr.id = ?`
    )
    .get(revisionId) as
    | { file_name: string; stored_name: string; sha256: string; project_id: number }
    | undefined

  if (!row) throw new AppError('NOT_FOUND', 'Report revision not found')
  assertReadProject(ctx.db, user, row.project_id)

  const path = join(ctx.reportsDir, `project-${row.project_id}`, row.stored_name)
  if (!existsSync(path)) throw new AppError('NOT_FOUND', 'Report PDF file is missing from disk')
  if (sha256Buf(readFileSync(path)) !== row.sha256) {
    throw new AppError('INTERNAL', 'Integrity check failed: report PDF on disk was modified')
  }
  return { path, fileName: row.file_name }
}

export function getReportPreviewBase64(
  ctx: AppContext,
  user: SessionUser,
  revisionId: number
): { fileName: string; base64: string } {
  const f = resolveReportFile(ctx, user, revisionId)
  return { fileName: f.fileName, base64: readFileSync(f.path).toString('base64') }
}

export async function renderCubeCertificateBuffer(
  db: Db,
  actor: SessionUser,
  labTestId: number
): Promise<{ fileName: string; buffer: Buffer }> {
  const test = getLabTest(db, actor, labTestId)
  if (test.testTypeCode !== 'CUBE_CRUSHING') {
    throw new AppError('VALIDATION', 'Certificate export is only available for Concrete Cube Crushing tests')
  }
  if (!test.resultsHistory.some((r) => r.isCurrent)) {
    throw new AppError('VALIDATION', 'Save raw cube data and calculate results before generating the certificate')
  }

  const project = getProject(db, actor, test.projectId)
  const settings = getSettings(db)
  const meta = loadClientAndSampleMeta(db, project.clientId, test.sampleId)
  const hist = getApprovalHistory(db, actor, { testCategory: 'LAB', testId: test.id })
  const rawCube = test.measurements[0]?.rawInput as CubeCrushingRawInput | undefined
  const certRef = rawCube?.certificateNo?.trim() || test.testReference

  const signOff: ReportSignOff = {
    reportReference: certRef,
    revisionNo: test.resultsHistory.find((r) => r.isCurrent)?.runNo ?? 1,
    statusLabel: test.status,
    reportDate: rawCube?.reportIssueDate?.trim() || new Date().toISOString().slice(0, 10),
    preparedBy: rawCube?.preparedBy?.trim() || test.technicianName || actor.fullName,
    checkedBy:
      rawCube?.reviewedBy?.trim() ||
      hist.find((h) => h.action === 'REVIEW_STARTED' || h.action === 'APPROVED')?.actedByName ||
      project.consultingEngineerName ||
      '',
    approvedBy:
      rawCube?.approvedBy?.trim() ||
      hist.find((h) => h.action === 'APPROVED' || h.action === 'RELEASED')?.actedByName ||
      '',
    notes: ''
  }

  const buffer = await renderConcreteCubeCertificatePdf({
    settings,
    project,
    clientName: project.clientName,
    clientAddress: meta.clientAddress,
    clientContact: meta.clientContact,
    sampleReference: test.sampleReference,
    sampleReceivedAt: meta.sampleReceivedAt,
    sampleSampledBy: meta.sampleSampledBy,
    test,
    signOff
  })

  const safeName = certRef.replace(/[^a-zA-Z0-9._-]/g, '_')
  return { fileName: `${safeName}-Cube-Certificate.pdf`, buffer }
}

export async function previewCubeCertificatePdf(
  db: Db,
  actor: SessionUser,
  labTestId: number
): Promise<{ fileName: string; base64: string }> {
  const { fileName, buffer } = await renderCubeCertificateBuffer(db, actor, labTestId)
  return { fileName, base64: buffer.toString('base64') }
}

export async function renderFdtCertificateBuffer(
  db: Db,
  actor: SessionUser,
  fieldTestId: number
): Promise<{ fileName: string; buffer: Buffer }> {
  const test = getFieldTest(db, actor, fieldTestId)
  if (test.testTypeCode !== 'FDT') {
    throw new AppError('VALIDATION', 'Certificate export is only available for Field Density Tests (FDT)')
  }
  if (!test.resultsHistory.some((r) => r.isCurrent)) {
    throw new AppError('VALIDATION', 'Save raw FDT data and calculate results before generating the certificate')
  }

  const project = getProject(db, actor, test.projectId)
  const settings = getSettings(db)
  const meta = loadClientAndSampleMeta(db, project.clientId)
  const hist = getApprovalHistory(db, actor, { testCategory: 'FIELD', testId: test.id })
  const rawFdt = test.measurements[0]?.rawInput as FdtRawInput | undefined
  const certRef = rawFdt?.certificateNo?.trim() || rawFdt?.labRefNo?.trim() || test.testReference

  const signOff: ReportSignOff = {
    reportReference: certRef,
    revisionNo: test.resultsHistory.find((r) => r.isCurrent)?.runNo ?? 1,
    statusLabel: test.status,
    reportDate: rawFdt?.reportIssueDate?.trim() || new Date().toISOString().slice(0, 10),
    preparedBy: rawFdt?.preparedBy?.trim() || test.technicianName || actor.fullName,
    checkedBy:
      rawFdt?.reviewedBy?.trim() ||
      hist.find((h) => h.action === 'REVIEW_STARTED' || h.action === 'APPROVED')?.actedByName ||
      project.consultingEngineerName ||
      '',
    approvedBy:
      rawFdt?.approvedBy?.trim() ||
      hist.find((h) => h.action === 'APPROVED' || h.action === 'RELEASED')?.actedByName ||
      '',
    notes: ''
  }

  const buffer = await renderFdtCertificatePdf({
    settings,
    project,
    clientName: project.clientName,
    clientAddress: meta.clientAddress,
    clientContact: meta.clientContact,
    test,
    signOff
  })

  const safeName = certRef.replace(/[^a-zA-Z0-9._-]/g, '_')
  return { fileName: `${safeName}-FDT-Certificate.pdf`, buffer }
}

export async function previewFdtCertificatePdf(
  db: Db,
  actor: SessionUser,
  fieldTestId: number
): Promise<{ fileName: string; base64: string }> {
  const { fileName, buffer } = await renderFdtCertificateBuffer(db, actor, fieldTestId)
  return { fileName, base64: buffer.toString('base64') }
}
