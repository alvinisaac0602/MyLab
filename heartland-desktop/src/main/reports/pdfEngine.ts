import PDFDocument from 'pdfkit'
import type {
  AcvAivResult,
  AggregatePassing0063Result,
  AggregateSgResult,
  AggregateSieveResult,
  AggregateTfvResult,
  AtterbergRawInput,
  AtterbergResult,
  BulkDensityVoidsResult,
  CbrRawInput,
  CbrResult,
  CubeCrushingRawInput,
  CubeCrushingResult,
  LaAbrasionResult,
  LabTestDetail,
  MoistureRawInput,
  MoistureResult,
  OrganicImpuritiesResult,
  ProctorRawInput,
  ProctorResult,
  SandBulkingResult,
  ShapeIndexResult,
  SieveRawInput,
  SieveResult,
  SiltClayResult,
  SpecificGravityRawInput,
  SpecificGravityResult,
  UcsRawInput,
  UcsResult
} from '@shared/lab'
import type {
  DcpRawInput,
  DcpPointResult,
  DcpResult,
  FdtRawInput,
  FdtResult,
  FieldTestDetail,
  ReboundHammerRawInput,
  ReboundHammerResult,
  SptRawInput,
  SptResult
} from '@shared/field'
import type { ProjectAnalysisSummary } from '@shared/analysis'
import type { AppSettings, AttachmentRecord, BoreholeRecord, LocationRecord, ProjectDetail, SampleRecord } from '@shared/types'
import { drawLineChart } from './charts'
import type { CoarseAggregateCertificateData, CoarseAggregateCertificateSample } from './coarseAggregateCertificate'
import type { FineAggregateCertificateData, FineAggregateCertificateSample } from './fineAggregateCertificate'
import {
  buildSoilSummaryData,
  SUMMARY_SIEVE_SIZES_MM,
  type SoilSummaryData
} from './soilSummary'
import { LAB_TEST_SUBCATEGORIES } from '@shared/lab'

type Doc = InstanceType<typeof PDFDocument>

export interface ReportSignOff {
  reportReference: string
  revisionNo: number
  statusLabel: string
  reportDate: string
  preparedBy: string
  checkedBy: string
  approvedBy: string
  notes: string
  preparedBySignature?: string | null
  checkedBySignature?: string | null
  approvedBySignature?: string | null
  approvedByStamp?: string | null
  laboratoryStamp?: string | null
}

export function drawDataUrlImage(
  doc: Doc,
  dataUrl: string | null | undefined,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  if (!dataUrl) return
  const m = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim())
  if (!m) return
  try {
    const buf = Buffer.from(m[2], 'base64')
    if (buf.length === 0) return
    doc.image(buf, x, y, { fit: [width, height], align: 'center', valign: 'center' })
  } catch {
    /* ignore malformed or unsupported image buffer */
  }
}

export interface IndividualLabReportPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  sampleReference: string
  sampleRecord?: SampleRecord
  sampleReceivedAt?: string | null
  sampleSampledBy?: string | null
  certificateNo?: string
  testMethod?: string
  quantityReceived?: string
  sampler?: string
  sampleReceptionDate?: string | null
  test: LabTestDetail
  signOff: ReportSignOff
}

export interface IndividualFieldReportPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  test: FieldTestDetail
  signOff: ReportSignOff
}

export interface CoarseAggregateCertificatePayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  data: CoarseAggregateCertificateData
  signOff: ReportSignOff
}

export interface FineAggregateCertificatePayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  data: FineAggregateCertificateData
  signOff: ReportSignOff
}

export interface SoilSummaryPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  certificateNo?: string
  testMethod?: string
  quantityReceived?: string
  sampler?: string
  sampleReceptionDate?: string | null
  data: SoilSummaryData
  extraLabTests?: LabTestDetail[]
  extraFieldTests?: FieldTestDetail[]
  approvedOnly?: boolean
  signOff: ReportSignOff
}

export interface ConsolidatedReportPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  certificateNo?: string
  testMethod?: string
  quantityReceived?: string
  sampler?: string
  sampleReceptionDate?: string | null
  locations: LocationRecord[]
  boreholes: BoreholeRecord[]
  samples: SampleRecord[]
  analysis: ProjectAnalysisSummary
  labTests: LabTestDetail[]
  fieldTests: FieldTestDetail[]
  attachments?: AttachmentRecord[]
  qaApprovals?: {
    testCategory: string
    testId: number
    action: string
    toStatus: string
    comments: string
    actedByName: string
    actedAt: string
  }[]
  approvedOnly?: boolean
  signOff: ReportSignOff
}

function renderToBuffer(build: (doc: Doc) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    build(doc)
    doc.end()
  })
}

function resolveLabProfile(settings: AppSettings) {
  const p = settings.laboratoryProfile
  const name = (p?.name || settings.laboratoryName || 'Laboratory').trim()
  const address = (p?.address ?? settings.laboratoryAddress ?? '').trim()
  const physicalLocation = (p?.physicalLocation ?? '').trim()
  const country = (p?.country ?? '').trim()
  const telephone = (p?.telephone ?? '').trim()
  const email = (p?.email ?? '').trim()
  const website = (p?.website ?? '').trim()
  const tagline = (p?.tagline ?? '').trim()
  const logoDataUrl = (p?.logoDataUrl ?? '').trim()
  const registrationNumber = (p?.registrationNumber ?? '').trim()
  const accreditationInfo = (p?.accreditationInfo ?? '').trim()
  const reportHeader = (p?.reportHeader || name.toUpperCase()).trim()
  const reportFooter = (p?.reportFooter || name).trim()
  const showSignatures = p?.showSignatures ?? true
  const showStamp = p?.showStamp ?? true
  const useLegacyCrest = p?.useLegacyCrest ?? false
  const disclaimer1 =
    (p?.reportDisclaimer1 ?? '').trim() ||
    `1 DISCLAIMER - The results provided herein apply only to the samples tested at ${name}${physicalLocation ? ` (${physicalLocation})` : ''}.`
  const disclaimer2 =
    (p?.reportDisclaimer2 ?? '').trim() ||
    `2 This test report shall not be reproduced except in full, and with written approval of ${name}.`

  return {
    name,
    address,
    physicalLocation,
    country,
    telephone,
    email,
    website,
    tagline,
    logoDataUrl,
    registrationNumber,
    accreditationInfo,
    reportHeader,
    reportFooter,
    showSignatures,
    showStamp,
    useLegacyCrest,
    disclaimer1,
    disclaimer2
  }
}

function drawHeader(doc: Doc, settings: AppSettings, title: string, signOff: ReportSignOff): void {
  const w = doc.page.width
  const prof = resolveLabProfile(settings)
  doc.rect(0, 0, w, 64).fill('#0b1b33')
  let textX = 42
  if (prof.logoDataUrl) {
    doc.roundedRect(42, 11, 42, 42, 4).fill('#ffffff')
    drawDataUrlImage(doc, prof.logoDataUrl, 44, 13, 38, 38)
    textX = 94
  }
  const contactSummary = [prof.address, prof.telephone, prof.email].filter(Boolean).join(' · ')
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#ffffff').text(prof.name, textX, 16, { width: w - textX - 188, ellipsis: true })
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#cbd5e1')
    .text(contactSummary || prof.tagline || 'Laboratory Testing Report', textX, 36, { width: w - textX - 188, ellipsis: true })
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff').text(signOff.reportReference, w - 180, 18, { width: 138, align: 'right' })
  doc.font('Helvetica').fontSize(8.5).fillColor('#cbd5e1').text(`Rev ${signOff.revisionNo} · ${signOff.statusLabel}`, w - 180, 34, { width: 138, align: 'right' })
  doc.y = 78
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0f172a').text(title, 42)
  const metaSub = [
    `Report date: ${signOff.reportDate}`,
    prof.registrationNumber ? `Reg: ${prof.registrationNumber}` : '',
    prof.accreditationInfo ? `Accreditation: ${prof.accreditationInfo}` : ''
  ]
    .filter(Boolean)
    .join('  ·  ')
  doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text(metaSub, 42)
  doc.moveDown(0.5)
  doc.moveTo(42, doc.y).lineTo(w - 42, doc.y).strokeColor('#cbd5e1').lineWidth(0.8).stroke()
  doc.moveDown(0.6)
}

function ensureSpace(doc: Doc, needed: number): void {
  if (doc.y + needed > doc.page.height - 80) doc.addPage()
}

function sectionTitle(doc: Doc, text: string): void {
  ensureSpace(doc, 32)
  doc.moveDown(0.4)
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#1e3a8a').text(text.toUpperCase(), 42)
  doc.moveDown(0.25)
}

function drawKeyValueGrid(doc: Doc, pairs: [string, string][]): void {
  const left = 42
  const colW = (doc.page.width - 84) / 2
  for (let i = 0; i < pairs.length; i += 2) {
    ensureSpace(doc, 22)
    const y = doc.y
    for (let c = 0; c < 2 && i + c < pairs.length; c++) {
      const [k, v] = pairs[i + c]
      const x = left + c * colW
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748b').text(`${k}:`, x, y, { width: 105 })
      doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(v || '—', x + 105, y, { width: colW - 115 })
    }
    doc.y = y + 16
  }
  doc.moveDown(0.3)
}

function drawTable(doc: Doc, headers: string[], rows: string[][], colWidths?: number[], onPageBreak?: () => void): void {
  const totalW = doc.page.width - 84
  const widths = colWidths ?? headers.map(() => totalW / headers.length)

  const renderHeader = () => {
    ensureSpace(doc, 26)
    const y = doc.y
    doc.rect(42, y, totalW, 18).fill('#f1f5f9')
    let x = 42
    headers.forEach((h, idx) => {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#334155').text(h, x + 4, y + 5, { width: widths[idx] - 8 })
      x += widths[idx]
    })
    doc.y = y + 18
  }

  renderHeader()
  for (const row of rows) {
    if (doc.y + 18 > doc.page.height - 75) {
      doc.addPage()
      onPageBreak?.()
      renderHeader()
    }
    const y = doc.y
    let x = 42
    row.forEach((cell, idx) => {
      doc.font('Helvetica').fontSize(8).fillColor('#0f172a').text(cell ?? '—', x + 4, y + 4, {
        width: widths[idx] - 8,
        lineBreak: false,
        ellipsis: true
      })
      x += widths[idx]
    })
    doc.moveTo(42, y + 16).lineTo(42 + totalW, y + 16).strokeColor('#e2e8f0').lineWidth(0.5).stroke()
    doc.y = y + 16
  }
  doc.moveDown(0.4)
}

function drawCompactDcpSummaryTable(
  doc: Doc,
  opts: { x: number; y: number; width: number; height: number; headers: string[]; rows: string[][]; fractions: number[] }
): void {
  const headerHeight = 18
  const rowHeight = (opts.height - headerHeight) / Math.max(1, opts.rows.length)
  const fontSize = Math.max(4.5, Math.min(7, rowHeight * 0.58))
  const widths = opts.fractions.map((fraction) => opts.width * fraction)

  doc.rect(opts.x, opts.y, opts.width, headerHeight).fill('#1e293b')
  let x = opts.x
  opts.headers.forEach((header, idx) => {
    doc.font('Helvetica-Bold').fontSize(Math.min(6.5, fontSize)).fillColor('#ffffff').text(header, x + 2, opts.y + 5, {
      width: widths[idx] - 4,
      lineBreak: false,
      ellipsis: true
    })
    x += widths[idx]
  })

  opts.rows.forEach((row, rowIdx) => {
    const y = opts.y + headerHeight + rowIdx * rowHeight
    if (rowIdx % 2 === 1) doc.rect(opts.x, y, opts.width, rowHeight).fill('#f8fafc')
    let cellX = opts.x
    row.forEach((cell, cellIdx) => {
      doc.font('Helvetica').fontSize(fontSize).fillColor('#0f172a').text(cell ?? '—', cellX + 2, y + Math.max(1, (rowHeight - fontSize) / 2), {
        width: widths[cellIdx] - 4,
        lineBreak: false,
        ellipsis: true
      })
      cellX += widths[cellIdx]
    })
    doc.moveTo(opts.x, y + rowHeight).lineTo(opts.x + opts.width, y + rowHeight).strokeColor('#cbd5e1').lineWidth(0.35).stroke()
  })

  let gridX = opts.x
  for (const width of widths) {
    gridX += width
    doc.moveTo(gridX, opts.y).lineTo(gridX, opts.y + opts.height).strokeColor('#cbd5e1').lineWidth(0.35).stroke()
  }
  doc.rect(opts.x, opts.y, opts.width, opts.height).strokeColor('#94a3b8').lineWidth(0.6).stroke()
}

function drawSignOffBlock(doc: Doc, signOff: ReportSignOff, settings?: AppSettings): void {
  const prof = resolveLabProfile(settings ?? ({} as AppSettings))
  ensureSpace(doc, 110)
  doc.moveDown(0.6)
  if (signOff.notes) {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155').text('Report notes:', 42)
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(signOff.notes, 42, doc.y, { width: doc.page.width - 84 })
    doc.moveDown(0.5)
  }
  const y = doc.y
  const w = (doc.page.width - 84) / 3
  const cols: { label: string; val: string; sig?: string | null; isApprover?: boolean }[] = [
    { label: 'Prepared by', val: signOff.preparedBy, sig: signOff.preparedBySignature },
    { label: 'Checked / Reviewed by', val: signOff.checkedBy || 'Pending review', sig: signOff.checkedBySignature },
    { label: 'Approved by', val: signOff.approvedBy || 'Pending approval', sig: signOff.approvedBySignature, isApprover: true }
  ]
  cols.forEach((c, idx) => {
    const x = 42 + idx * w
    doc.rect(x, y, w - 6, 62).strokeColor('#cbd5e1').lineWidth(0.7).stroke()
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748b').text(c.label.toUpperCase(), x + 6, y + 6)
    if (prof.showSignatures) {
      drawDataUrlImage(doc, c.sig, x + 8, y + 17, w - 26, 26)
    }
    if (prof.showStamp && c.isApprover && signOff.approvedBy) {
      drawDataUrlImage(doc, signOff.approvedByStamp || signOff.laboratoryStamp, x + w - 58, y + 6, 48, 48)
    }
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(c.val, x + 6, y + 46, { width: w - 18 })
  })
  doc.y = y + 70
}

function stampFooters(doc: Doc, signOff: ReportSignOff, settings?: AppSettings): void {
  const prof = resolveLabProfile(settings ?? ({} as AppSettings))
  const range = doc.bufferedPageRange()
  const prefix = prof.reportFooter ? `${prof.reportFooter} · ` : ''
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    const y = doc.page.height - 34
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(
      `${prefix}MyLab · ${signOff.reportReference} (Rev ${signOff.revisionNo}) · Page ${i + 1} of ${range.count}`,
      42,
      y,
      { width: doc.page.width - 84, align: 'center' }
    )
  }
}

function renderLabBody(doc: Doc, test: LabTestDetail): void {
  const cur = test.resultsHistory.find((r) => r.isCurrent) ?? test.resultsHistory[0]
  const raw = test.measurements[0]?.rawInput
  if (!cur) return

  sectionTitle(doc, 'Calculated Results')
  const res = cur.results as Record<string, unknown>

  switch (test.testTypeCode) {
    case 'MOISTURE_CONTENT': {
      const r = res as unknown as MoistureResult
      drawKeyValueGrid(doc, [['Average moisture content', r.averageMoisturePct != null ? `${r.averageMoisturePct.toFixed(1)} %` : '—']])
      drawTable(
        doc,
        ['Container', 'Water mass (g)', 'Dry soil mass (g)', 'Moisture (%)'],
        r.trials.map((t) => [t.containerId, t.waterMassG.toFixed(2), t.drySoilMassG.toFixed(2), t.moisturePct.toFixed(1)])
      )
      break
    }
    case 'SIEVE_ANALYSIS': {
      const r = res as unknown as SieveResult
      const gradingPass = r.gradingErrorPass ?? r.massLossPct < 1
      const summaryRows: [string, string][] = []
      if (r.wetSoilBeforeSoakingMassG != null) {
        summaryRows.push([
          'Mass of wet soil before soaking',
          `${r.wetSoilBeforeSoakingMassG.toFixed(2)} g${r.wetSoilBeforeSoakingLabel ? ` (${r.wetSoilBeforeSoakingLabel})` : ''}`
        ])
        summaryRows.push([
          'Average moisture content (pre-soaking)',
          r.averagePreSoakMoisturePct != null ? `${r.averagePreSoakMoisturePct.toFixed(1)} %` : '—'
        ])
        summaryRows.push([
          'Initial Dry Mass of soil before soaking',
          r.initialDryMassBeforeSoakingG != null ? `${r.initialDryMassBeforeSoakingG.toFixed(2)} g` : '—'
        ])
      }
      summaryRows.push(
        ['Initial wt. before washing', `${r.totalDryMassG.toFixed(2)} g`],
        ['Dry wt. after washing', r.dryMassAfterWashingG != null ? `${r.dryMassAfterWashingG.toFixed(2)} g` : '—'],
        ['Wash loss / Total sieved', `${(r.washLossG ?? 0).toFixed(2)} g / ${r.sumMassG.toFixed(2)} g`],
        ['% Grading Error (<1%)', `${r.massLossPct.toFixed(2)}% (${gradingPass ? 'TRUE / PASS' : 'FALSE / CHECK'})`],
        [
          'Gravel / Sand / Clay & Silt',
          `${r.gravelPct != null ? `${r.gravelPct.toFixed(1)}%` : '—'} / ${r.sandPct != null ? `${r.sandPct.toFixed(1)}%` : '—'} / ${r.finesPct != null ? `${r.finesPct.toFixed(1)}%` : '—'}`
        ],
        [
          'Grading Modulus / Fineness Modulus',
          `${r.gradingModulus != null ? r.gradingModulus.toFixed(3) : '—'} / ${r.finenessModulus != null ? r.finenessModulus.toFixed(2) : '—'}`
        ],
        ['D10 / D30 / D60', `${r.d10Mm ?? '—'} / ${r.d30Mm ?? '—'} / ${r.d60Mm ?? '—'} mm`],
        ['Cu / Cc', `${r.cu ?? '—'} / ${r.cc ?? '—'}`]
      )
      drawKeyValueGrid(doc, summaryRows)
      if (r.preSoakMoistureTrials && r.preSoakMoistureTrials.length > 0) {
        drawTable(
          doc,
          ['Pre-soak Container', 'Water mass (g)', 'Dry soil mass (g)', 'Moisture (%)'],
          r.preSoakMoistureTrials.map((t) => [
            t.containerId,
            t.waterMassG.toFixed(2),
            t.drySoilMassG.toFixed(2),
            t.moisturePct.toFixed(1)
          ])
        )
      }
      const tableRows: string[][] = r.rows.map((x) => [
        x.sieveSizeMm.toFixed(x.sieveSizeMm < 1 ? 3 : 2),
        x.massRetainedG.toFixed(1),
        (x.cumMassRetainedG ?? 0).toFixed(1),
        `${x.cumPctRetained.toFixed(1)}%`,
        `${x.pctPassing.toFixed(1)}%`
      ])
      tableRows.push([
        'Pan',
        r.panMassG.toFixed(1),
        (r.panCumMassRetainedG ?? r.sumMassG).toFixed(1),
        `${(r.panCumPctRetained ?? 0).toFixed(1)}%`,
        `${(r.panPctPassing ?? 0).toFixed(1)}%`
      ])
      if ((r.washLossG ?? 0) > 0) {
        tableRows.push(['Wash Loss', r.washLossG.toFixed(1), '—', '—', '—'])
      }
      tableRows.push(['Total', r.sumMassG.toFixed(1), '—', '—', gradingPass ? '<1% TRUE' : '>1% CHECK'])
      drawTable(doc, ['Sieve (mm)', 'Partial Retained (g)', 'Cum. Retained (g)', 'Cum. Retained (%)', 'Passing (%)'], tableRows)
      if (r.curve.length >= 2) {
        ensureSpace(doc, 185)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 170,
          title: 'Particle-Size Distribution Curve',
          xLabel: 'Particle Diameter (mm, log scale)',
          yLabel: '% Passing',
          xScale: 'log',
          yDomain: [0, 100],
          series: [{ name: '% Passing', color: '#245cb8', points: r.curve.map((c) => ({ x: c.sieveSizeMm, y: c.pctPassing })) }]
        })
        doc.y += 178
      }
      break
    }
    case 'ATTERBERG_LIMITS': {
      const r = res as unknown as AtterbergResult
      drawKeyValueGrid(doc, [
        ['Test Method', r.method === 'CONE_PENETROMETER' ? 'Cone Penetrometer (BS EN ISO 17892-12)' : 'Casagrande Percussion'],
        ['Liquid Limit (LL)', r.liquidLimitPct != null ? `${r.liquidLimitPct.toFixed(1)} %` : 'NP'],
        ['Plastic Limit (PL)', r.plasticLimitPct != null ? `${r.plasticLimitPct.toFixed(1)} %` : 'NP'],
        ['Plasticity Index (PI)', r.plasticityIndexPct != null ? `${r.plasticityIndexPct.toFixed(1)} %` : 'NP'],
        ['Linear Shrinkage (LS)', r.linearShrinkagePct != null ? `${r.linearShrinkagePct.toFixed(1)} %` : '—'],
        [
          'Plastic Modulus / Shrinkage Product',
          `${r.plasticModulus ?? '—'} / ${r.shrinkageProduct ?? '—'}`
        ],
        ['Plasticity Chart / R²', `${r.uscsPlasticityClass ?? '—'} (R² = ${r.rSquared ?? '—'})`]
      ])
      if (r.method === 'CONE_PENETROMETER' && r.conePoints && r.conePoints.length >= 2) {
        drawTable(
          doc,
          ['Point', 'Containers', 'Avg Penetration (mm)', 'Avg Moisture (%)', 'Fitted Penetration (mm)'],
          r.conePoints.map((pt) => [
            String(pt.pointIndex),
            pt.readings.map((x) => x.containerId).join(', '),
            pt.avgPenetrationMm.toFixed(2),
            pt.avgMoisturePct.toFixed(2),
            pt.fittedPenetrationMm != null ? pt.fittedPenetrationMm.toFixed(2) : '—'
          ])
        )
        ensureSpace(doc, 180)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 165,
          title: 'Cone Penetration vs Moisture Content',
          xLabel: 'Moisture Content (%)',
          yLabel: 'Penetration (mm)',
          xScale: 'linear',
          series: [
            {
              name: 'Regression',
              color: '#245cb8',
              points: r.conePoints
                .filter((c) => c.fittedPenetrationMm != null)
                .map((c) => ({ x: c.avgMoisturePct, y: c.fittedPenetrationMm! }))
            },
            {
              name: 'Measured',
              color: '#0f172a',
              drawLine: false,
              points: r.conePoints.map((c) => ({ x: c.avgMoisturePct, y: c.avgPenetrationMm }))
            }
          ]
        })
        doc.y += 174
      } else if (r.flowCurve.length >= 2) {
        ensureSpace(doc, 180)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 165,
          title: 'Casagrande Flow Curve',
          xLabel: 'Number of Blows (log scale)',
          yLabel: 'Moisture (%)',
          xScale: 'log',
          referenceLinesX: [{ x: 25, label: 'N=25' }],
          series: [
            { name: 'Fitted', color: '#245cb8', points: r.flowCurve.map((c) => ({ x: c.blows, y: c.fittedPct })) },
            { name: 'Measured', color: '#0f172a', drawLine: false, points: r.flowCurve.map((c) => ({ x: c.blows, y: c.moisturePct })) }
          ]
        })
        doc.y += 174
      }
      break
    }
    case 'CBR': {
      const r = res as unknown as CbrResult
      const cbrIn = raw as CbrRawInput | undefined
      if (r.mode === 'THREE_POINT' && r.specimens && r.specimens.length > 0) {
        drawKeyValueGrid(doc, [
          ['Air-Dry / Before-Soaking MC', `${r.airDryMoisturePct ?? '—'}% / ${r.beforeSoakingMoisturePct ?? '—'}%`],
          ['Standard Ref. Loads', `${r.standardRef25Kn} kN @ 2.5 mm · ${r.standardRef50Kn} kN @ 5.0 mm`],
          ['Proving Ring Factor', r.provingRingFactor != null ? String(r.provingRingFactor) : '—'],
          ['Water to Add', r.waterToBeAddedMl != null ? `${r.waterToBeAddedMl} ml` : '—']
        ])
        drawTable(
          doc,
          ['Effort', 'Mould', 'Dry Density (kg/m³)', 'Rel. Comp (%)', 'Swell (%)', 'CBR 2.5mm (%)', 'CBR 5.0mm (%)', 'Reported CBR (%)'],
          r.specimens.map((sp) => [
            sp.label,
            sp.mouldNo || '—',
            sp.dryDensityKgM3 != null ? String(sp.dryDensityKgM3) : '—',
            sp.relativeCompactionPct != null ? `${sp.relativeCompactionPct}%` : '—',
            `${sp.swellPct.toFixed(2)}%`,
            sp.cbr25Pct != null ? sp.cbr25Pct.toFixed(1) : '—',
            sp.cbr50Pct != null ? sp.cbr50Pct.toFixed(1) : '—',
            sp.reportedCbrPct != null ? sp.reportedCbrPct.toFixed(1) : '—'
          ])
        )
        const colors = ['#dc2626', '#245cb8', '#0f172a']
        if (r.specimens.some((sp) => sp.curve.length >= 2)) {
          ensureSpace(doc, 180)
          drawLineChart(doc, {
            x: 42,
            y: doc.y,
            width: doc.page.width - 84,
            height: 165,
            title: '3-Point CBR Force vs Penetration',
            xLabel: 'Penetration (mm)',
            yLabel: 'Load (kN)',
            referenceLinesX: [{ x: 2.5, label: '2.5' }, { x: 5.0, label: '5.0' }],
            series: r.specimens.map((sp, idx) => ({
              name: sp.label,
              color: colors[idx % colors.length],
              points: sp.curve.map((c) => ({ x: c.correctedPenetrationMm, y: c.loadKn }))
            }))
          })
          doc.y += 174
        }
        if (r.threePointSummary) {
          const s = r.threePointSummary
          sectionTitle(doc, '3-Point CBR Summary (HEL/TF/1-E — Dry Density vs CBR)')
          drawKeyValueGrid(doc, [
            ['MDD / OMC / NMC', `${s.mddKgM3 != null ? `${s.mddKgM3} kg/m³` : '—'} / ${s.omcPct != null ? `${s.omcPct.toFixed(1)}%` : '—'} / ${s.nmcPct != null ? `${s.nmcPct.toFixed(1)}%` : '—'}`],
            ['Linear Fit (DD = a + b·CBR)', s.slope != null && s.intercept != null ? `Slope ${s.slope.toFixed(3)} · Intercept ${s.intercept.toFixed(1)}${s.rSquared != null ? ` · R² = ${s.rSquared.toFixed(3)}` : ''}` : '—']
          ])
          if (s.targets.length > 0) {
            drawTable(
              doc,
              ['Compaction Target', 'Target Dry Density (kg/m³)', 'CBR — Linear Fit (%)', 'CBR — Interpolated (%)', 'Notes'],
              s.targets.map((t) => [
                `${t.pctMdd}% of MDD`,
                t.targetDryDensityKgM3.toFixed(2),
                t.cbrPct != null ? t.cbrPct.toFixed(1) : '—',
                t.cbrPiecewisePct != null ? t.cbrPiecewisePct.toFixed(1) : '—',
                t.cbrPct == null ? 'Below regression range' : t.extrapolated ? 'Extrapolated' : 'Within tested range'
              ])
            )
          }
          if (s.points.length >= 2) {
            const sortedPts = [...s.points].sort((a, b) => a.reportedCbrPct - b.reportedCbrPct)
            const maxCbr = Math.max(...sortedPts.map((p) => p.reportedCbrPct), 10)
            const fitSeries: { x: number; y: number }[] =
              s.slope != null && s.slope > 0 && s.intercept != null
                ? [
                    { x: 0, y: s.intercept },
                    { x: maxCbr * 1.05, y: s.intercept + s.slope * (maxCbr * 1.05) }
                  ]
                : []
            ensureSpace(doc, 185)
            drawLineChart(doc, {
              x: 42,
              y: doc.y,
              width: doc.page.width - 84,
              height: 165,
              title: 'Dry Density vs Reported CBR (HEL/TF/1-E)',
              xLabel: 'Reported CBR (%)',
              yLabel: 'Dry Density (kg/m³)',
              referenceLinesX: s.targets
                .filter((t) => t.cbrPct != null && t.cbrPct > 0 && t.cbrPct <= maxCbr * 1.1)
                .map((t) => ({ x: t.cbrPct!, label: `${t.pctMdd}%` })),
              series: [
                {
                  name: 'Measured',
                  color: '#245cb8',
                  points: sortedPts.map((p) => ({ x: p.reportedCbrPct, y: p.dryDensityKgM3 }))
                },
                ...(fitSeries.length === 2
                  ? [{ name: 'Linear fit', color: '#dc2626', dashed: true, points: fitSeries }]
                  : [])
              ]
            })
            doc.y += 174
          }
        }
      } else {
        drawKeyValueGrid(doc, [
          ['Specimen ID', r.specimenId],
          ['Condition', cbrIn?.soaked ? `Soaked (${cbrIn.soakingHours ?? '—'} h, swell ${cbrIn.swellPct ?? '—'}%)` : 'Unsoaked'],
          ['CBR @ 2.5 mm', r.cbr25Pct != null ? `${r.cbr25Pct.toFixed(1)} %` : '—'],
          ['CBR @ 5.0 mm', r.cbr50Pct != null ? `${r.cbr50Pct.toFixed(1)} %` : '—'],
          ['Reported CBR', r.reportedCbrPct != null ? `${r.reportedCbrPct.toFixed(1)} % (at ${r.governingPenetrationMm} mm)` : '—']
        ])
        if (r.curve.length >= 2) {
          ensureSpace(doc, 180)
          drawLineChart(doc, {
            x: 42,
            y: doc.y,
            width: doc.page.width - 84,
            height: 165,
            title: 'CBR Load-Penetration Curve',
            xLabel: 'Corrected Penetration (mm)',
            yLabel: 'Load (kN)',
            referenceLinesX: [{ x: 2.5, label: '2.5' }, { x: 5.0, label: '5.0' }],
            series: [{ name: 'Load', color: '#245cb8', points: r.curve.map((c) => ({ x: c.correctedPenetrationMm, y: c.loadKn })) }]
          })
          doc.y += 174
        }
      }
      break
    }
    case 'CUBE_CRUSHING': {
      const r = res as unknown as CubeCrushingResult
      const cIn = raw as CubeCrushingRawInput | undefined
      const passSummary =
        r.evaluatedCount && r.evaluatedCount > 0
          ? `${r.passedCount ?? 0}/${r.evaluatedCount} PASSED`
          : r.meetsTarget === true
            ? 'PASS'
            : r.meetsTarget === false
              ? 'FAIL'
              : '—'
      drawKeyValueGrid(doc, [
        ['Certificate / Grade', `${r.certificateNo || '—'} / ${r.concreteGrade || '—'}`],
        ['Sample reception / Sampler', `${r.sampleReceptionDate || '—'} / ${r.sampler || '—'}`],
        ['Quantity received / Age', `${r.quantityReceived || `${r.specimens.length} CUBES`} / ${r.ageDays != null ? `${r.ageDays} days` : '—'}`],
        [
          'Average density / strength',
          `${r.averageDensityKgM3 != null ? `${r.averageDensityKgM3} kg/m³` : '—'} / ${r.averageStrengthMpa != null ? `${r.averageStrengthMpa.toFixed(1)} MPa` : '—'}`
        ],
        [
          'Required strength / Outcome',
          `${r.targetStrengthMpa != null ? `${r.targetStrengthMpa.toFixed(1)} MPa` : '—'} / ${passSummary}`
        ]
      ])
      drawTable(
        doc,
        [
          'Cube Label',
          'Test Item',
          'Date Made',
          'Date Tested',
          'Age (Days)',
          'Size WxDxH',
          'Mass (g)',
          'Density',
          'Load (kN)',
          'Strength (MPa)',
          'Req. (MPa)',
          'Result'
        ],
        r.specimens.map((s) => {
          const effReq = s.requiredStrengthMpa ?? r.targetStrengthMpa ?? null
          const status = s.status ?? (effReq != null ? (s.compressiveStrengthMpa >= effReq ? 'PASS' : 'FAIL') : null)
          return [
            s.cubeId,
            s.testItem || '—',
            s.dateMade || cIn?.castingDate || '—',
            s.dateTested || cIn?.testingDate || '—',
            s.ageDays != null ? String(s.ageDays) : r.ageDays != null ? String(r.ageDays) : '—',
            s.sizeLabel || '150x150x150',
            s.massG != null ? String(s.massG) : '—',
            s.densityKgM3 != null ? String(s.densityKgM3) : '—',
            s.failureLoadKn.toFixed(2),
            s.compressiveStrengthMpa.toFixed(1),
            effReq != null ? effReq.toFixed(1) : '—',
            status ?? '—'
          ]
        })
      )
      break
    }
    case 'PROCTOR': {
      const r = res as unknown as ProctorResult
      drawKeyValueGrid(doc, [
        ['Compaction effort', r.compactionEffort],
        [
          'Maximum Dry Density (MDD)',
          r.mddKgM3 != null
            ? `${r.mddKgM3.toFixed(1)} kg/m³ (${r.mddMgM3?.toFixed(3) ?? '—'} Mg/m³)`
            : r.mddMgM3 != null
              ? `${r.mddMgM3.toFixed(3)} Mg/m³`
              : '—'
        ],
        ['Optimum Moisture (OMC)', r.omcPct != null ? `${r.omcPct.toFixed(1)} %` : '—'],
        ['Curve method', r.methodUsed ?? '—']
      ])
      drawTable(
        doc,
        ['Test / Container', 'Moisture (%)', 'Wet density (kg/m³ | Mg/m³)', 'Dry density (kg/m³ | Mg/m³)', 'ZAV (Mg/m³)'],
        r.points.map((p) => [
          p.containerId ? `${p.pointId} (${p.containerId})` : p.pointId,
          `${p.moisturePct.toFixed(1)}%`,
          `${p.wetDensityKgM3 ?? Math.round(p.wetDensityMgM3 * 1000)} (${p.wetDensityMgM3.toFixed(3)})`,
          `${p.dryDensityKgM3 != null ? p.dryDensityKgM3.toFixed(1) : (p.dryDensityMgM3 * 1000).toFixed(1)} (${p.dryDensityMgM3.toFixed(3)})`,
          p.zavDryDensityMgM3 != null ? p.zavDryDensityMgM3.toFixed(3) : '—'
        ])
      )
      if (r.fittedCurve.length >= 2) {
        ensureSpace(doc, 192)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 175,
          title: 'Moisture-Density Compaction Curve',
          xLabel: 'Moisture Content (%)',
          yLabel: 'Dry Density (Mg/m³)',
          showLegend: true,
          series: [
            {
              name: 'Compaction curve',
              color: '#245cb8',
              points: r.fittedCurve.map((c) => ({ x: c.moisturePct, y: c.fittedDryDensityMgM3 }))
            },
            {
              name: 'Measured points',
              color: '#ea580c',
              drawLine: false,
              points: r.points.map((p) => ({ x: p.moisturePct, y: p.dryDensityMgM3 }))
            }
          ]
        })
        doc.y += 184
      }
      break
    }
    case 'SPECIFIC_GRAVITY': {
      const r = res as unknown as SpecificGravityResult
      drawKeyValueGrid(doc, [['Average Specific Gravity (Gs)', r.averageGs != null ? r.averageGs.toFixed(3) : '—']])
      drawTable(
        doc,
        ['Pycnometer', 'Dry soil mass (g)', 'Displaced water (g)', 'Specific gravity (Gs)'],
        r.trials.map((t) => [t.pycnometerId, t.drySoilMassG.toFixed(2), t.displacedWaterMassG.toFixed(2), t.specificGravity.toFixed(3)])
      )
      break
    }
    case 'UCS': {
      const r = res as unknown as UcsResult
      drawKeyValueGrid(doc, [
        ['Specimen ID / H:D', `${r.specimenId} (H/D = ${r.hToDRatio})`],
        ['Peak strength (qu)', r.peakStrengthKpa != null ? `${r.peakStrengthKpa.toFixed(1)} kPa` : '—'],
        ['Undrained shear (cu)', r.undrainedShearStrengthKpa != null ? `${r.undrainedShearStrengthKpa.toFixed(1)} kPa` : '—'],
        ['Strain at failure', r.strainAtFailurePct != null ? `${r.strainAtFailurePct.toFixed(2)} %` : '—']
      ])
      if (r.curve.length >= 2) {
        ensureSpace(doc, 180)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 165,
          title: 'UCS Stress-Strain Curve',
          xLabel: 'Axial Strain (%)',
          yLabel: 'Axial Stress (kPa)',
          series: [{ name: 'Stress', color: '#245cb8', points: r.curve.map((c) => ({ x: c.axialStrainPct, y: c.stressKpa })) }]
        })
        doc.y += 174
      }
      break
    }
    case 'FA_MOISTURE_CONTENT':
    case 'CA_MOISTURE_CONTENT': {
      const r = res as unknown as MoistureResult
      drawKeyValueGrid(doc, [['Average moisture content', r.averageMoisturePct != null ? `${r.averageMoisturePct.toFixed(1)} %` : '—']])
      drawTable(
        doc,
        ['Container', 'Water mass (g)', 'Dry soil mass (g)', 'Moisture (%)'],
        r.trials.map((t) => [t.containerId, t.waterMassG.toFixed(2), t.drySoilMassG.toFixed(2), t.moisturePct.toFixed(1)])
      )
      break
    }
    case 'FA_SIEVE_ANALYSIS':
    case 'CA_SIEVE_ANALYSIS': {
      const r = res as unknown as AggregateSieveResult
      const hasLimits = r.rows.some((x) => x.lowerLimitPct != null || x.upperLimitPct != null)
      const isFine = r.kind === 'FINE'
      drawKeyValueGrid(doc, [
        ...(isFine
          ? [['Controlled Form / Method', 'HEL/TF/3-A (Rev 2, Issue 3) | BS EN 933-1:2012'] as [string, string]]
          : []),
        ['Aggregate type / Source', `${isFine ? 'Fine Aggregate' : 'Coarse Aggregate'}${r.source ? ` · ${r.source}` : ''}`],
        [
          isFine ? 'Initial dry M3 / Recovered' : 'Initial dry M1 / Recovered',
          `${r.totalDryMassG.toFixed(1)} g / ${r.sumMassRecoveredG.toFixed(1)} g (${r.massLossPct.toFixed(2)}% loss)`
        ],
        [
          isFine ? 'After wash M2 / Wash (M3−M2)' : 'After wash M2 / Wash (M1−M2)',
          r.dryMassAfterWashingG != null
            ? `${r.dryMassAfterWashingG.toFixed(1)} g / ${r.washLossG?.toFixed(1) ?? '0.0'} g`
            : `${r.totalPctRetained.toFixed(2)}% retained / <75µm: ${r.pctPassing75Um != null ? `${r.pctPassing75Um.toFixed(1)}%` : '—'}`
        ],
        [
          hasLimits ? `Spec: ${r.specTitle || 'Custom Limits'}` : 'Fineness Modulus / D10-D30-D60',
          hasLimits
            ? `${r.specCompliant === true ? 'COMPLIANT' : r.specCompliant === false ? 'OUT OF SPEC' : 'Configured'}${isFine ? ` · FM ${r.finenessModulus ?? '—'} · <75µm: ${r.pctPassing75Um != null ? `${r.pctPassing75Um.toFixed(1)}%` : '—'}` : ''}`
            : `${r.finenessModulus ?? '—'} / ${r.d10Mm ?? '—'}-${r.d30Mm ?? '—'}-${r.d60Mm ?? '—'} mm`
        ]
      ])
      const tableRows = r.rows.map((x) => [
        String(x.sieveSizeMm),
        x.massRetainedG.toFixed(1),
        x.cumMassRetainedG.toFixed(1),
        `${x.cumPctRetained.toFixed(1)}%`,
        `${x.pctPassing.toFixed(1)}%`,
        x.lowerLimitPct != null ? String(x.lowerLimitPct) : '—',
        x.upperLimitPct != null ? String(x.upperLimitPct) : '—'
      ])
      tableRows.push([
        'Pan',
        r.panMassG.toFixed(1),
        r.sumMassRecoveredG.toFixed(1),
        r.panCumPctRetained != null ? `${r.panCumPctRetained.toFixed(1)}%` : '—',
        '—',
        '—',
        '—'
      ])
      drawTable(
        doc,
        ['Sieve (mm)', 'Mass Ret. (g)', 'Cum. Ret. (g)', 'Cum. % Ret.', '% Passing', 'Lower Limit', 'Upper Limit'],
        tableRows
      )
      if (r.curve.length >= 2) {
        ensureSpace(doc, 180)
        const lowerPts = r.curve
          .filter((c) => c.lowerLimitPct != null)
          .map((c) => ({ x: c.sieveSizeMm, y: c.lowerLimitPct as number }))
        const upperPts = r.curve
          .filter((c) => c.upperLimitPct != null)
          .map((c) => ({ x: c.sieveSizeMm, y: c.upperLimitPct as number }))
        const series = [
          { name: '% Passing', color: '#245cb8', points: r.curve.map((c) => ({ x: c.sieveSizeMm, y: c.pctPassing })) }
        ]
        if (lowerPts.length >= 2) series.push({ name: 'Lower Limit', color: '#059669', dashed: true, points: lowerPts } as (typeof series)[0])
        if (upperPts.length >= 2) series.push({ name: 'Upper Limit', color: '#d97706', dashed: true, points: upperPts } as (typeof series)[0])
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 165,
          title: `${r.kind === 'FINE' ? 'Fine' : 'Coarse'} Aggregate Gradation Curve`,
          xLabel: 'Sieve Size (mm, log scale)',
          yLabel: 'Percentage Passing (%)',
          xScale: 'log',
          yDomain: [0, 100],
          series
        })
        doc.y += 174
      }
      break
    }
    case 'FA_SPECIFIC_GRAVITY': {
      const r = res as unknown as AggregateSgResult
      drawKeyValueGrid(doc, [
        ['Controlled Form', 'HEL/TF/3-B (Rev 2, Issue 3) | Effective 2025-05-01'],
        ['Standard / Method', 'AASHTO T 84 / ASTM C128 / BS EN 1097-6 (Pycnometer Method)'],
        ['Source / Material', `${r.source || '—'} / ${r.materialDescription || r.sampleDescription || 'Fine Aggregate'}`],
        [
          'Mean SG (OD / SSD / Apparent)',
          `${r.averageBulkSgOd?.toFixed(3) ?? '—'} / ${r.averageBulkSgSsd?.toFixed(3) ?? '—'} / ${r.averageApparentSg?.toFixed(3) ?? '—'}`
        ],
        ['Mean Water Absorption', r.averageWaterAbsorptionPct != null ? `${r.averageWaterAbsorptionPct.toFixed(2)} %` : '—']
      ])
      const meanVal = (arr: (number | null | undefined)[], dp: number) => {
        const nums = arr.filter((x): x is number => x != null)
        return nums.length > 0 ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(dp) : '—'
      }
      drawTable(
        doc,
        ['Parameter', 'Sym', ...r.trials.map((t) => t.trialId), 'Mean'],
        [
          ['Pycnometer No.', '—', ...r.trials.map((t) => t.vesselNo || '—'), '—'],
          [
            'Mass of saturated surface-dry aggregate in air (g)',
            'A',
            ...r.trials.map((t) => (t.ssdMassAG != null ? t.ssdMassAG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.ssdMassAG), 1)
          ],
          [
            'Mass of Pycnometer + sample filled with water (g)',
            'B',
            ...r.trials.map((t) => (t.pycnometerSampleWaterBG != null ? t.pycnometerSampleWaterBG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.pycnometerSampleWaterBG), 1)
          ],
          [
            'Mass of Pycnometer filled with water only (g)',
            'C',
            ...r.trials.map((t) => (t.pycnometerWaterOnlyCG != null ? t.pycnometerWaterOnlyCG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.pycnometerWaterOnlyCG), 1)
          ],
          [
            'Mass of oven-dry aggregate in air (g)',
            'D',
            ...r.trials.map((t) => (t.ovenDryMassDG != null ? t.ovenDryMassDG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.ovenDryMassDG), 1)
          ],
          [
            'Bulk Specific Gravity (Oven Dry)',
            'OD',
            ...r.trials.map((t) => t.bulkSgOd.toFixed(3)),
            r.averageBulkSgOd?.toFixed(3) ?? '—'
          ],
          [
            'Bulk Specific Gravity (SSD)',
            'SSD',
            ...r.trials.map((t) => t.bulkSgSsd.toFixed(3)),
            r.averageBulkSgSsd?.toFixed(3) ?? '—'
          ],
          [
            'Apparent Specific Gravity',
            'App',
            ...r.trials.map((t) => t.apparentSg.toFixed(3)),
            r.averageApparentSg?.toFixed(3) ?? '—'
          ],
          [
            'Water Absorption (%)',
            '%',
            ...r.trials.map((t) => `${t.waterAbsorptionPct.toFixed(2)}%`),
            r.averageWaterAbsorptionPct != null ? `${r.averageWaterAbsorptionPct.toFixed(2)}%` : '—'
          ]
        ]
      )
      break
    }
    case 'CA_SPECIFIC_GRAVITY': {
      const r = res as unknown as AggregateSgResult
      const isVessel = r.method === 'VESSEL'
      drawKeyValueGrid(doc, [
        ['Controlled Form', 'HEL/TF/2-B (Rev 2, Issue 3) | Effective 2025-05-01'],
        ['Standard / Method', isVessel ? 'BS EN 1097-6:2013 (Pycnometer / Vessel Method)' : 'BS 812: Part 2: 1975 / ASTM C127 (Wire Basket Method)'],
        ['Source / Material', `${r.source || '—'} / ${r.materialDescription || '—'}`],
        [
          'Mean RD (OD / SSD / Apparent)',
          `${r.averageBulkSgOd?.toFixed(3) ?? '—'} / ${r.averageBulkSgSsd?.toFixed(3) ?? '—'} / ${r.averageApparentSg?.toFixed(3) ?? '—'}`
        ],
        ['Mean Water Absorption', r.averageWaterAbsorptionPct != null ? `${r.averageWaterAbsorptionPct.toFixed(3)} %` : '—']
      ])
      const meanVal = (arr: (number | null | undefined)[], dp: number) => {
        const nums = arr.filter((x): x is number => x != null)
        return nums.length > 0 ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(dp) : '—'
      }
      drawTable(
        doc,
        ['Parameter', 'Sym', ...r.trials.map((t) => t.trialId), 'Mean'],
        [
          [
            isVessel ? 'Vessel No.' : 'Basket No.',
            '—',
            ...r.trials.map((t) => t.vesselNo || '—'),
            '—'
          ],
          [
            'Mass of saturated surface-dry aggregate in air (g)',
            'A',
            ...r.trials.map((t) => (t.ssdMassAG != null ? t.ssdMassAG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.ssdMassAG), 1)
          ],
          [
            isVessel ? 'Mass of vessel + sample filled with water (g)' : 'Mass of basket + sample in water (g)',
            'B',
            ...r.trials.map((t) => (t.basketSampleWaterBG != null ? t.basketSampleWaterBG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.basketSampleWaterBG), 1)
          ],
          [
            isVessel ? 'Mass of vessel filled with water only (g)' : 'Mass of empty basket in water (g)',
            'C',
            ...r.trials.map((t) => (t.emptyBasketWaterCG != null ? t.emptyBasketWaterCG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.emptyBasketWaterCG), 1)
          ],
          [
            'Mass of oven-dry aggregate in air (g)',
            'D',
            ...r.trials.map((t) => (t.ovenDryMassDG != null ? t.ovenDryMassDG.toFixed(1) : '—')),
            meanVal(r.trials.map((t) => t.ovenDryMassDG), 1)
          ],
          [
            'Relative density (oven-dry basis)',
            'D/[A-(B-C)]',
            ...r.trials.map((t) => t.bulkSgOd.toFixed(3)),
            r.averageBulkSgOd != null ? r.averageBulkSgOd.toFixed(3) : '—'
          ],
          [
            'Relative density (SSD basis)',
            'A/[A-(B-C)]',
            ...r.trials.map((t) => t.bulkSgSsd.toFixed(3)),
            r.averageBulkSgSsd != null ? r.averageBulkSgSsd.toFixed(3) : '—'
          ],
          [
            'Apparent Relative Density',
            'D/[D-(B-C)]',
            ...r.trials.map((t) => t.apparentSg.toFixed(3)),
            r.averageApparentSg != null ? r.averageApparentSg.toFixed(3) : '—'
          ],
          [
            'Water Absorption (%)',
            '(A-D)*100/D',
            ...r.trials.map((t) => t.waterAbsorptionPct.toFixed(3)),
            r.averageWaterAbsorptionPct != null ? r.averageWaterAbsorptionPct.toFixed(3) : '—'
          ]
        ]
      )
      break
    }
    case 'FA_SILT_CLAY': {
      const r = res as unknown as SiltClayResult
      drawKeyValueGrid(doc, [
        ['Washing method', r.washingMethod],
        ['Average material < 75 µm', r.averagePctFiner75Um != null ? `${r.averagePctFiner75Um.toFixed(2)} %` : '—']
      ])
      drawTable(
        doc,
        ['Trial', 'Initial dry (g)', 'Washed dry (g)', 'Loss (g)', '% Finer than 75 µm'],
        r.trials.map((t) => [t.trialId, t.initialDryMassG.toFixed(1), t.finalDryMassG.toFixed(1), t.lossMassG.toFixed(1), `${t.pctFiner75Um.toFixed(2)}%`])
      )
      break
    }
    case 'FA_PASSING_0063': {
      const r = res as unknown as AggregatePassing0063Result
      drawKeyValueGrid(doc, [
        ['Controlled Form', 'HEL/TF/3-D (Rev 2, Issue 3) | Effective 2025-05-01'],
        ['Standard / Method', 'AASHTO T 11 / BS EN 933-1 (0.063 mm Sieve Washing)'],
        ['Source / Description', `${r.source || '—'} / ${r.sampleDescription || 'Fine Aggregate'}`],
        [
          'Average Passing / Retained 0.063 mm',
          `${r.averagePctPassing0063 != null ? `${r.averagePctPassing0063.toFixed(2)}%` : '—'} passing · ${r.averagePctRetained0063 != null ? `${r.averagePctRetained0063.toFixed(2)}%` : '—'} retained`
        ],
        [
          'Specification Limit',
          r.specMaxPassingPct != null
            ? `<= ${r.specMaxPassingPct}% (${r.specPass === true ? 'PASS' : r.specPass === false ? 'EXCEEDS LIMIT' : '—'})`
            : 'Not specified'
        ]
      ])
      const activeTrials = r.trials.filter((t) => t.active)
      drawTable(
        doc,
        ['Parameter', 'Sym', ...activeTrials.map((t) => `Test ${t.trialId}`), 'Average'],
        [
          [
            'Initial dry weight before washing (g)',
            'A',
            ...activeTrials.map((t) => t.initialDryMassAG.toFixed(1)),
            activeTrials.length > 0
              ? (activeTrials.reduce((a, b) => a + b.initialDryMassAG, 0) / activeTrials.length).toFixed(1)
              : '—'
          ],
          [
            'Dry weight after washing on 0.063 mm sieve (g)',
            'B',
            ...activeTrials.map((t) => t.dryMassAfterWashingBG.toFixed(1)),
            activeTrials.length > 0
              ? (activeTrials.reduce((a, b) => a + b.dryMassAfterWashingBG, 0) / activeTrials.length).toFixed(1)
              : '—'
          ],
          [
            'Weight passing 0.063 mm sieve (g)',
            'A-B',
            ...activeTrials.map((t) => (t.massPassingG != null ? t.massPassingG.toFixed(2) : '—')),
            '—'
          ],
          [
            'Fine passing 0.063 mm sieve (%)',
            '%',
            ...activeTrials.map((t) => (t.pctPassing0063 != null ? `${t.pctPassing0063.toFixed(2)}%` : '—')),
            r.averagePctPassing0063 != null ? `${r.averagePctPassing0063.toFixed(2)}%` : '—'
          ],
          [
            'Fine retained on 0.063 mm sieve (%)',
            '%',
            ...activeTrials.map((t) => (t.pctRetained0063 != null ? `${t.pctRetained0063.toFixed(2)}%` : '—')),
            r.averagePctRetained0063 != null ? `${r.averagePctRetained0063.toFixed(2)}%` : '—'
          ]
        ]
      )
      break
    }
    case 'FA_BULKING': {
      const r = res as unknown as SandBulkingResult
      drawKeyValueGrid(doc, [
        ['Moisture condition', r.moistureCondition],
        ['Average Bulking', r.averageBulkingPct != null ? `${r.averageBulkingPct.toFixed(1)} %` : '—']
      ])
      drawTable(
        doc,
        ['Trial', 'Initial wet vol (ml)', 'Saturated vol (ml)', 'Bulking (%)'],
        r.trials.map((t) => [t.trialId, t.initialWetVolumeMl.toFixed(1), t.saturatedVolumeMl.toFixed(1), `${t.bulkingPct.toFixed(1)}%`])
      )
      break
    }
    case 'FA_ORGANIC_IMPURITIES': {
      const r = res as unknown as OrganicImpuritiesResult
      drawKeyValueGrid(doc, [
        ['Preparation', r.preparationMethod],
        ['Standard reference', r.standardReference],
        ['Colour observed', r.colourObserved],
        ['Conclusion', r.conclusion],
        ['Qualitative assessment', r.qualitativeSummary]
      ])
      break
    }
    case 'CA_ACV': {
      const r = res as unknown as AcvAivResult
      drawKeyValueGrid(doc, [
        ['Sample description / Source', `${r.sampleDescription || '—'} / ${r.source || '—'}`],
        ['Average A.C.V (%) / Spread', `${r.averagePct != null ? `${r.averagePct.toFixed(1)} %` : '—'} / ${r.spreadPct != null ? `${r.spreadPct.toFixed(1)} %` : '—'}`]
      ])
      const headers = ['Parameter', ...r.trials.map((t) => t.trialId)]
      const acvRows: string[][] = [
        ['(A) Wt Before Crushing (g)', ...r.trials.map((t) => t.initialMassG.toFixed(1))],
        ['(B) Wt After Crushing (g)', ...r.trials.map((t) => (t.massAfterCrushingG ?? t.initialMassG).toFixed(1))],
        ['(C) Wt Retained After Crushing (g)', ...r.trials.map((t) => (t.retainedMassG != null ? t.retainedMassG.toFixed(1) : '—'))],
        [`(D) Wt Passing Sieve ${r.trials[0]?.testSieveMm ?? 2.36} mm (g)`, ...r.trials.map((t) => t.passingMassG.toFixed(1))],
        ['A.C.V (%)  (D / B) × 100', ...r.trials.map((t) => t.valuePct.toFixed(1))],
        ['AVERAGE RESULTS %', r.averagePct != null ? r.averagePct.toFixed(1) : '—', ...r.trials.slice(1).map(() => '')]
      ]
      drawTable(doc, headers, acvRows)
      ensureSpace(doc, 16)
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text('NB: If (C + D) differs from B by more than 10 g, repeat the test.', 42)
      break
    }
    case 'CA_AIV': {
      const r = res as unknown as AcvAivResult
      const kpiRows: [string, string][] = [
        ['Controlled Form', 'HEL/TF/2-G (Rev 2, Issue 3) | Effective 2025-05-01'],
        ['Standard', 'BS 812: Part 112: 1990 (Form Ref: BS 812 Part 110:1990)'],
        ['Sample description / Source', `${r.sampleDescription || '—'} / ${r.source || '—'}`],
        [
          'Average A.I.V (%) / Spread',
          `${r.averagePct != null ? `${r.averagePct.toFixed(1)} %` : '—'} / ${r.spreadPct != null ? `${r.spreadPct.toFixed(1)} %` : '—'}`
        ]
      ]
      if (r.specifiedLimit) {
        kpiRows.push(['Specified Limits', r.specifiedLimit])
      }
      drawKeyValueGrid(doc, kpiRows)
      const headers = ['Parameter', ...r.trials.map((t) => t.trialId)]
      const aivRows: string[][] = [
        ['(A) Wt Before Test (g)', ...r.trials.map((t) => t.initialMassG.toFixed(1))],
        ['(B) Wt After Test (g)', ...r.trials.map((t) => (t.massAfterCrushingG ?? t.initialMassG).toFixed(1))],
        ['(C) Wt Retained After Test (g)', ...r.trials.map((t) => (t.retainedMassG != null ? t.retainedMassG.toFixed(1) : '—'))],
        [`(D) Wt Passing Sieve ${r.trials[0]?.testSieveMm ?? 2.36} mm (g)`, ...r.trials.map((t) => t.passingMassG.toFixed(1))],
        ['A.I.V (%)  (D / B) × 100', ...r.trials.map((t) => t.valuePct.toFixed(1))],
        ['AVERAGE RESULTS %', r.averagePct != null ? r.averagePct.toFixed(1) : '—', ...r.trials.slice(1).map(() => '')]
      ]
      drawTable(doc, headers, aivRows)
      ensureSpace(doc, 16)
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text('NB: If (C + D) differs from B by more than 1 g, repeat the test.', 42)
      break
    }
    case 'CA_TFV': {
      const r = res as unknown as AggregateTfvResult
      drawKeyValueGrid(doc, [
        ['Controlled Form', 'HEL/TF/2-F (Rev 2, Issue 3) | Effective 2025-05-01'],
        ['Standard', 'BS 812: Part 111: 1990 (Form Ref: BS 812 PART 111:112:1990)'],
        ['Sample description / Source', `${r.sampleDescription || '—'} / ${r.source || '—'}`],
        ['TFV Dry / TFV Soaked', `${r.dry.tfvKn != null ? `${r.dry.tfvKn.toFixed(1)} kN` : '—'} / ${r.soaked.tfvKn != null ? `${r.soaked.tfvKn.toFixed(1)} kN` : '—'}`],
        ['Wet / Dry Ratio', r.wetDryRatioPct != null ? `${r.wetDryRatioPct.toFixed(1)}% (Spec > ${r.specMinWetDryPct}%)` : '—']
      ])

      const drawTfvPdfSection = (title: string, sec: AggregateTfvResult['dry']) => {
        const active = sec.trials.filter((t) => t.active)
        if (active.length === 0) return
        ensureSpace(doc, 22)
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(title, 42)
        const hdr = ['Parameter', ...active.map((t) => `Test ${t.trialId}${t.discarded ? ' (Disc.)' : ''}`)]
        const rows = [
          ['Crushing force f (kN)', ...active.map((t) => t.crushingForceKn.toFixed(1))],
          ['Wt after crushing M1 (g)', ...active.map((t) => t.massAfterCrushingM1G.toFixed(1))],
          [`Wt retained ${r.testSieveMm} mm M3 (g)`, ...active.map((t) => (t.massRetainedM3G != null ? t.massRetainedM3G.toFixed(1) : '—'))],
          [`Wt passing ${r.testSieveMm} mm M2 (g)`, ...active.map((t) => t.massPassingM2G.toFixed(1))],
          ['10% Fines Value m = M2/M1×100 (%)', ...active.map((t) => (t.finesPctM != null ? `${t.finesPctM.toFixed(2)}%` : '—'))],
          ['Average m (%) / Force f (kN)', `${sec.averageFinesPctM?.toFixed(2) ?? '—'}% / ${sec.averageForceKn?.toFixed(1) ?? '—'} kN`, ...active.slice(1).map(() => '')],
          ['F = (14 × f) / (m + 4) (kN)', sec.tfvKn != null ? `${sec.tfvKn.toFixed(1)} kN` : '—', ...active.slice(1).map(() => '')]
        ]
        drawTable(doc, hdr, rows)
      }

      drawTfvPdfSection('10% FINE VALUE DRY', r.dry)
      drawTfvPdfSection('10% FINE VALUE SOAKED', r.soaked)
      ensureSpace(doc, 16)
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
        `F = 14f/(m+4) · Validity window: 7.5%–12.5% (BS 812-111) · Spec: TFV > ${r.specMinTfvKn} kN, Wet/Dry > ${r.specMinWetDryPct}%`,
        42
      )
      break
    }
    case 'CA_FLAKINESS':
    case 'CA_ELONGATION': {
      const r = res as unknown as ShapeIndexResult
      const comp = r.companionResult
      const isFi = r.indexKind === 'FLAKINESS'
      const kpiPairs: [string, string][] = [
        ['Controlled Form', 'HEL/TF/2-E (Rev 2, Issue 3) | Effective 2025-05-01'],
        ['Standard', isFi ? 'BS 812: 105.1: 1989 / BS 812: 105.2: 1990' : 'BS 812: 105.2: 1990 / BS 812: 105.1: 1989'],
        ['Sample Description / Source', `${r.sampleDescription || '—'} / ${r.materialSource || '—'}`],
        [
          isFi ? 'Flakiness Index (FI)' : 'Elongation Index (EI)',
          r.indexPct != null ? `${r.indexPct.toFixed(1)} % (excl. < 5% fractions)` : '—'
        ]
      ]
      if (comp && comp.indexPct != null) {
        kpiPairs.push([
          comp.indexKind === 'FLAKINESS' ? 'Companion Flakiness Index (FI)' : 'Companion Elongation Index (EI)',
          `${comp.indexPct.toFixed(1)} %`
        ])
      }
      drawKeyValueGrid(doc, kpiPairs)

      const drawShapeSectionTable = (sec: {
        indexKind: 'FLAKINESS' | 'ELONGATION'
        fractions: ShapeIndexResult['fractions']
        subTotalMassG?: number
        subTotalGaugeMassG?: number
        totalTestedMassG: number
        totalGaugeMassG: number
        indexPct: number | null
      }) => {
        const secFi = sec.indexKind === 'FLAKINESS'
        const dimHeader = secFi ? 'Slot Width (mm)' : 'Pin Gap (mm)'
        const gaugeHeader = secFi ? 'Passing (g)' : 'Retained (g)'
        const subMass = sec.subTotalMassG ?? sec.fractions.reduce((a, f) => a + f.fractionMassG, 0)
        const subGauge = sec.subTotalGaugeMassG ?? sec.fractions.reduce((a, f) => a + f.gaugeMassG, 0)
        const rows = sec.fractions.map((f) => [
          f.sieveRangeMm || f.fractionLabel,
          f.fractionMassG.toFixed(1),
          f.pctFraction != null ? `${f.pctFraction.toFixed(1)}%${f.excludedBelow5Pct && f.fractionMassG > 0 ? ' *' : ''}` : '—',
          f.gaugeDimensionMm != null ? f.gaugeDimensionMm.toFixed(2) : '—',
          f.gaugeMassG.toFixed(1),
          `${f.pctInFraction.toFixed(1)}%`
        ])
        rows.push(['Sub-total', subMass.toFixed(1), subMass > 0 ? '100.0%' : '—', '—', subGauge.toFixed(1), '—'])
        rows.push([
          'Excl. < 5% fractions',
          sec.totalTestedMassG.toFixed(1),
          '* excluded',
          secFi ? 'FI (%)' : 'EI (%)',
          sec.totalGaugeMassG.toFixed(1),
          sec.indexPct != null ? `${sec.indexPct.toFixed(1)}%` : '—'
        ])
        drawTable(doc, ['Sieve (mm)', 'Total Mass (g)', '% Fraction', dimHeader, gaugeHeader, '% in Fraction'], rows)
      }

      drawShapeSectionTable(r)
      if (comp && comp.fractions.some((f) => f.fractionMassG > 0)) {
        ensureSpace(doc, 22)
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#0f172a')
          .text(
            comp.indexKind === 'FLAKINESS'
              ? 'Section I — Companion Flakiness Index (FI) (BS 812: 105.1: 1989)'
              : 'Section II — Companion Elongation Index (EI) (BS 812: 105.2: 1990)',
            42
          )
        drawShapeSectionTable(comp)
      }
      break
    }
    case 'CA_LA_ABRASION': {
      const r = res as unknown as LaAbrasionResult
      drawKeyValueGrid(doc, [
        ['Grading / Revolutions / Balls', `Grading ${r.grading} · ${r.revolutions} rev · ${r.steelBallCount} steel balls`],
        ['Initial / Final retained', `${r.initialMassG.toFixed(1)} g / ${r.finalRetainedMassG.toFixed(1)} g (sieve ${r.testSieveMm} mm)`],
        ['LA Abrasion Loss', r.abrasionLossPct != null ? `${r.abrasionLossPct.toFixed(1)} %` : '—']
      ])
      break
    }
    case 'CA_BULK_DENSITY_VOIDS': {
      const r = res as unknown as BulkDensityVoidsResult
      drawKeyValueGrid(doc, [
        ['Sample description / Source', `${r.sampleDescription || '—'} / ${r.sampleSource || '—'}`],
        [
          'Average Rodded Bulk Density',
          r.averageRoddedGCm3 != null
            ? `${r.averageRoddedGCm3.toFixed(4)} g/cm³ (${r.averageBulkDensityKgM3} kg/m³)`
            : r.averageBulkDensityKgM3 != null
              ? `${r.averageBulkDensityKgM3} kg/m³`
              : '—'
        ],
        [
          'Average Loose Bulk Density',
          r.averageLooseGCm3 != null
            ? `${r.averageLooseGCm3.toFixed(4)} g/cm³ (${r.averageLooseKgM3} kg/m³)`
            : '—'
        ],
        ['Average Voids (Rodded / Loose)', `${r.averageVoidsPct != null ? `${r.averageVoidsPct.toFixed(1)}%` : '—'} / ${r.averageLooseVoidsPct != null ? `${r.averageLooseVoidsPct.toFixed(1)}%` : '—'}`]
      ])
      const buildSection = (label: string, items: typeof r.trials, avgG?: number | null) => {
        if (!items || items.length === 0) return
        sectionTitle(doc, label)
        const headers = ['Test Number', 'Unit', ...items.map((t) => t.trialId)]
        const rows = [
          ['Mass of can', 'g', ...items.map((t) => (t.measureMassG != null ? t.measureMassG.toFixed(1) : '—'))],
          ['Mass of sample + can', 'g', ...items.map((t) => (t.measurePlusAggMassG != null ? t.measurePlusAggMassG.toFixed(2) : '—'))],
          ['Volume of can', 'cm³', ...items.map((t) => (t.volumeCm3 != null ? t.volumeCm3.toFixed(3) : (t.measureVolumeL * 1000).toFixed(1)))],
          ['Mass of Sample', 'g', ...items.map((t) => t.netAggregateMassG.toFixed(2))],
          [label === 'RODDED BULK DENSITY' ? 'Rodded Density' : 'Loose Density', 'g/cm³', ...items.map((t) => (t.densityGCm3 != null ? t.densityGCm3.toFixed(4) : t.bulkDensityMgM3.toFixed(3)))],
          ['Average', 'g/cm³', avgG != null ? avgG.toFixed(4) : '—', ...items.slice(1).map(() => '')]
        ]
        drawTable(doc, headers, rows)
      }
      buildSection(r.compactionMethod === 'LOOSE' && !r.looseTrials ? 'LOOSE BULK DENSITY' : 'RODDED BULK DENSITY', r.trials, r.averageRoddedGCm3)
      if (r.looseTrials && r.looseTrials.length > 0) {
        buildSection('LOOSE BULK DENSITY', r.looseTrials, r.averageLooseGCm3)
      }
      break
    }
  }

  if (cur.validation.length > 0) {
    sectionTitle(doc, 'Validation & Engineering Notes')
    for (const v of cur.validation) {
      ensureSpace(doc, 16)
      doc.font('Helvetica').fontSize(8).fillColor(v.severity === 'error' ? '#b91c1c' : '#92400e').text(`• [${v.severity.toUpperCase()}] ${v.message}`, 42)
    }
  }
  void (raw as MoistureRawInput | SieveRawInput | AtterbergRawInput | ProctorRawInput | SpecificGravityRawInput | UcsRawInput | undefined)
}

function renderFieldBody(doc: Doc, test: FieldTestDetail): void {
  const cur = test.resultsHistory.find((r) => r.isCurrent) ?? test.resultsHistory[0]
  const raw = test.measurements[0]?.rawInput
  if (!cur) return

  sectionTitle(doc, 'Calculated Field Results')
  const res = cur.results as Record<string, unknown>

  switch (test.testTypeCode) {
    case 'SPT': {
      const r = res as unknown as SptResult
      const sIn = raw as SptRawInput | undefined
      drawKeyValueGrid(doc, [
        ['Depth interval', `${r.depthFromM.toFixed(2)} – ${r.depthToM.toFixed(2)} m`],
        ['Measured N-value', `${r.measuredN ?? '—'}${r.refusal ? ' (REFUSAL)' : ''}`],
        ['Corrected N60 / N55', r.n60 != null ? String(r.n60) : 'Not applied'],
        ['Seating / Test drive', `${r.seatingBlows} blows (${r.seatingPenetrationMm} mm) / ${r.testDrivePenetrationMm} mm`],
        ['Soil description', sIn?.soilDescription ?? '—'],
        ['Hammer / Groundwater', `${sIn?.hammerType || '—'} / ${sIn?.groundwaterDepthM != null ? `${sIn.groundwaterDepthM} m` : 'None'}`]
      ])
      if (r.excelRows && r.excelRows.length > 0) {
        ensureSpace(doc, 100)
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#1e293b').text('Allowable Bearing Capacity from Standard Penetration Test (HLE/TF/FD/06)', 42)
        doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text('Evaluated per Bowles (1996) / Meyerhof (1965) for 25 mm permissible settlement across widths B = 1..7 m', 42)
        doc.moveDown(0.3)
        drawTable(
          doc,
          ['BH No.', 'Depth (m)', 'Blows', 'N', 'CER', 'N55', 'Qall 1m', '2m', '3m', '4m', '5m', '6m', '7m'],
          r.excelRows.map((er) => [
            er.bhNo || 'BH-01',
            `${er.depthFromM.toFixed(1)}–${er.depthToM.toFixed(2)}`,
            er.blowsText,
            String(er.measuredN),
            er.cer.toFixed(4),
            er.n55.toFixed(2),
            (er.qall[1] ?? 0).toFixed(1),
            (er.qall[2] ?? 0).toFixed(1),
            (er.qall[3] ?? 0).toFixed(1),
            (er.qall[4] ?? 0).toFixed(1),
            (er.qall[5] ?? 0).toFixed(1),
            (er.qall[6] ?? 0).toFixed(1),
            (er.qall[7] ?? 0).toFixed(1)
          ])
        )
      }
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text(r.correctionNote, 42)
      break
    }
    case 'DCP': {
      const r = res as unknown as DcpResult
      const dIn = raw as DcpRawInput | undefined
      const dcpPoints =
        r.points && r.points.length > 0
          ? r.points
          : [
              {
                pointId: 'pt_1',
                testPoint: dIn?.testPoint || 'POINT 1',
                soilProfileNotes: dIn?.soilProfileNotes || '',
                weather: dIn?.weather || '',
                technicianName: dIn?.technicianName || '',
                totalBlows: r.totalBlows,
                initialDepthMm: r.initialDepthMm,
                finalDepthMm: r.finalDepthMm,
                totalPenetrationMm: r.totalPenetrationMm,
                averageDpiMmPerBlow: r.averageDpiMmPerBlow,
                cbrCorrelation: r.cbrCorrelation ?? 'HEARTLAND_TRL',
                zeroReadingMm: r.zeroReadingMm ?? 0,
                testStartDepthM: r.testStartDepthM ?? 0,
                rodExtensionOffsetMm: r.rodExtensionOffsetMm ?? 25,
                intervals: r.intervals,
                penetrationCurve: r.penetrationCurve,
                dpiCurve: r.dpiCurve,
                excelRows: r.excelRows ?? [],
                cbrStepCurve: r.cbrStepCurve ?? [],
                bearingCapacity: r.bearingCapacity ?? [],
                bearingSummary: r.bearingSummary ?? { intervalM: 0.3, factorOfSafety: 3, minAllowableKpa: null, maxAllowableKpa: null }
              }
            ]
      const chartPalette = ['#1d4ed8', '#0f766e', '#b45309', '#7c3aed', '#be123c', '#0369a1']
      const bearingPoints = dcpPoints
        .filter((pt) => pt.bearingCapacity.length > 0)
        .slice()
        .sort((a, b) => a.testStartDepthM - b.testStartDepthM)
      const bearingGroups: DcpPointResult[][] = []
      for (const pt of bearingPoints) {
        const group = bearingGroups[bearingGroups.length - 1]
        const previous = group?.[group.length - 1]
        if (
          group &&
          previous &&
          pt.testStartDepthM > previous.testStartDepthM + 0.01 &&
          Math.abs(previous.finalDepthMm / 1000 - pt.testStartDepthM) <= 0.1
        ) {
          group.push(pt)
        } else {
          bearingGroups.push([pt])
        }
      }
      const normalizeSeriesName = (label: string) =>
        label
          .trim()
          .replace(/[\s_-]*(?:SURFACE|SURF|TOP|BOTTOM|BTTM|BOT)$/i, '')
          .replace(/^FDN(?=[\s_-]|$)/i, 'FOUNDATION')
          .replace(/^ANC(?=[\s_-]|$)/i, 'ANCHOR')
          .replace(/[\s_-]+/g, '_')
          .toUpperCase()
      const summaryRows = dcpPoints.flatMap((pt) => {
        const capacityRows = [...pt.bearingCapacity].sort((a, b) => a.depthM - b.depthM)
        if (capacityRows.length === 0) {
          return [[
            pt.testPoint,
            `${(pt.testStartDepthM ?? 0).toFixed(2)}–${(pt.finalDepthMm / 1000).toFixed(2)}`,
            '—',
            '—',
            '—',
            '—',
            '—',
            '—'
          ]]
        }
        return capacityRows.map((row, idx) => [
          idx === 0 ? pt.testPoint : '',
          row.depthM.toFixed(2),
          row.penetrationIndexMmPerBlow.toFixed(2),
          row.approxNValue.toFixed(2),
          row.ucsQuKpa.toFixed(1),
          row.undrainedCohesionCuKpa.toFixed(1),
          row.ultimateBearingKpa.toFixed(1),
          row.allowableBearingKpa.toFixed(1)
        ])
      })
      // Give the complete point summary and its plot one dedicated landscape page.
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
      sectionTitle(doc, 'Evaluation of Bearing Capacities Using DCP Results')
      const summaryTop = doc.y
      const summaryHeight = doc.page.height - summaryTop - 36
      const summaryTableX = 36
      const summaryTableWidth = 400
      const summaryChartX = 450
      const summaryChartWidth = doc.page.width - summaryChartX - 36
      drawCompactDcpSummaryTable(doc, {
        x: summaryTableX,
        y: summaryTop,
        width: summaryTableWidth,
        height: summaryHeight,
        headers: ['Location ID', 'Depth m', 'DPI mm/blow', 'Approx N', 'qu kPa', 'Cu kPa', 'Ultimate kPa', 'Allowable kPa'],
        rows: summaryRows,
        fractions: [0.22, 0.08, 0.12, 0.1, 0.1, 0.09, 0.14, 0.15]
      })
      const bcSeries = bearingGroups
        .map((group, idx) => {
          const rowsByDepth = new Map<number, (typeof group)[number]['bearingCapacity'][number]>()
          for (const pt of group) {
            for (const row of pt.bearingCapacity) rowsByDepth.set(Number(row.depthM.toFixed(2)), row)
          }
          const labels = Array.from(new Set(group.map((pt) => normalizeSeriesName(pt.testPoint))))
          return {
            name: labels.join(' / '),
            color: chartPalette[idx % chartPalette.length],
            drawLine: true,
            points: Array.from(rowsByDepth.entries())
              .sort(([a], [b]) => a - b)
              .map(([depthM, row]) => ({ x: row.allowableBearingKpa, y: -depthM }))
          }
        })
        .filter((series) => series.points.length >= 2)

      if (bcSeries.length > 0) {
        const allBcPts = bcSeries.flatMap((s) => s.points)
        const maxAllow = Math.max(10, ...allBcPts.map((p) => p.x))
        const maxDepthAbs = Math.max(0.3, ...allBcPts.map((p) => Math.abs(p.y)))
        const niceMaxX = Math.ceil(maxAllow * 1.1)
        const niceMaxDepth = Math.ceil(maxDepthAbs / 0.3) * 0.3
        drawLineChart(doc, {
          x: summaryChartX,
          y: summaryTop,
          width: summaryChartWidth,
          height: summaryHeight,
          title: 'Allowable Bearing Capacity (kPa) vs Depth (m)',
          xLabel: 'Allowable Bearing Capacity (kPa)',
          yLabel: 'Depth (m)',
          xAxisPosition: 'top',
          xDomain: [0, niceMaxX],
          yDomain: [-niceMaxDepth, 0],
          reverseY: false,
          showLegend: bcSeries.length > 1,
          series: bcSeries
        })
      }
      doc.y = summaryTop + summaryHeight

      break
    }
    case 'FDT': {
      const r = res as unknown as FdtResult
      const fIn = raw as FdtRawInput | undefined
      if (r.points && r.points.length > 0) {
        drawKeyValueGrid(doc, [
          ['Lab Ref / Structure', `${r.labRefNo || '—'} / ${r.structureLayer || '—'}`],
          ['Material / Position', `${r.materialDescription || '—'} / ${r.testPosition || '—'}`],
          ['Mean Dry Density', r.dryDensityMgM3 != null ? `${r.dryDensityMgM3.toFixed(3)} Mg/m³` : '—'],
          [
            'Statistical Acceptance',
            r.statistics?.status
              ? `${r.statistics.status} (Mean ${r.statistics.meanCompactionPct?.toFixed(2)}% vs Criteria ${r.statistics.passingCriteriaPct?.toFixed(2)}%)`
              : r.compactionPct != null
                ? `${r.compactionPct.toFixed(1)}%`
                : '—'
          ]
        ])
        drawTable(
          doc,
          ['Point', 'Tray', 'Sand F', 'Sand Hole (g)', 'Vol (cm³)', 'Wet Dens.', 'Avg MC (%)', 'Dry Dens.', 'MDD', 'RC (%)'],
          r.points.map((pt) => [
            pt.pointId,
            pt.trayNumber || '—',
            pt.sandBulkDensityMgM3 ? pt.sandBulkDensityMgM3.toFixed(4) : '—',
            pt.sandInHoleMassG != null ? pt.sandInHoleMassG.toFixed(1) : '—',
            pt.holeVolumeCm3 != null ? pt.holeVolumeCm3.toFixed(1) : '—',
            pt.wetDensityMgM3 != null ? pt.wetDensityMgM3.toFixed(3) : '—',
            pt.averageMoisturePct != null ? pt.averageMoisturePct.toFixed(2) : '—',
            pt.dryDensityMgM3 != null ? pt.dryDensityMgM3.toFixed(3) : '—',
            pt.mddMgM3 != null ? pt.mddMgM3.toFixed(4) : '—',
            pt.compactionPct != null ? `${pt.compactionPct.toFixed(2)}%` : '—'
          ])
        )
        if (r.statistics) {
          drawKeyValueGrid(doc, [
            ['Mean / Std Dev (N)', `${r.statistics.meanCompactionPct ?? '—'}% / ${r.statistics.stdDevPct ?? '—'} (N=${r.statistics.count})`],
            ['Student t / K / Min Spec', `${r.statistics.studentT ?? '—'} / ${r.statistics.kFactor} / ${r.statistics.minSpecPct ?? '—'}%`]
          ])
        }
      } else {
        drawKeyValueGrid(doc, [
          ['Sand in hole / Volume', `${r.sandInHoleMassG ?? '—'} g / ${r.holeVolumeCm3 ?? '—'} cm³`],
          ['Wet density', r.wetDensityMgM3 != null ? `${r.wetDensityMgM3.toFixed(3)} Mg/m³` : '—'],
          ['Moisture content', r.moistureContentPct != null ? `${r.moistureContentPct.toFixed(1)} %` : '—'],
          ['Dry density', r.dryDensityMgM3 != null ? `${r.dryDensityMgM3.toFixed(3)} Mg/m³` : '—'],
          ['Reference MDD / Compaction', `${r.mddMgM3 ?? '—'} Mg/m³ / ${r.compactionPct != null ? `${r.compactionPct.toFixed(1)} %` : '—'}`],
          ['Sand bulk density', fIn ? `${fIn.sandBulkDensityMgM3} Mg/m³` : '—']
        ])
      }
      break
    }
    case 'REBOUND_HAMMER': {
      const r = res as unknown as ReboundHammerResult
      const rhIn = raw as ReboundHammerRawInput | undefined
      drawKeyValueGrid(doc, [
        ['Concrete element', r.concreteElementId],
        ['Orientation / Correction', `${r.orientation} (${r.orientationCorrection >= 0 ? '+' : ''}${r.orientationCorrection})`],
        ['Readings count / Outliers', `${r.count} readings / ${r.outlierCount} > ±6`],
        ['Mean / Median', `${r.rawMean ?? '—'} / ${r.rawMedian ?? '—'}`],
        ['Governing / Corrected R', `${r.governingReboundIndex ?? '—'} / ${r.correctedReboundNumber ?? '—'}`],
        ['Hammer serial / Calib.', `${rhIn?.hammerSerialNo || '—'} / ${rhIn?.calibrationDate || '—'}`]
      ])
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#92400e').text(r.disclaimer, 42, doc.y, { width: doc.page.width - 84 })
      break
    }
  }

  if (cur.validation.length > 0) {
    sectionTitle(doc, 'Validation & Engineering Notes')
    for (const v of cur.validation) {
      ensureSpace(doc, 16)
      doc.font('Helvetica').fontSize(8).fillColor(v.severity === 'error' ? '#b91c1c' : '#92400e').text(`• [${v.severity.toUpperCase()}] ${v.message}`, 42)
    }
  }
}

const CERT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

function formatCertificateDate(rawDate?: string | null): string {
  if (!rawDate) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawDate.trim())
  if (!m) return rawDate.trim()
  const yy = m[1].slice(-2)
  const monIdx = Number(m[2]) - 1
  const dd = m[3]
  const mon = CERT_MONTHS[monIdx] ?? m[2]
  return `${dd}-${mon}-${yy}`
}

function drawHeartlandLogo(doc: Doc, x: number, y: number): void {
  // Vector recreation of the Heartland Engineers crest (hard hat / shield + wordmark)
  doc.save()
  const cx = x + 22
  const cy = y + 23
  // Dark slate outer base
  doc.circle(cx, cy, 19).fill('#1e293b')
  // Red hard hat / shield dome (upper half clipped from circle)
  doc.save()
  doc.rect(cx - 20, cy - 20, 40, 21).clip()
  doc.circle(cx, cy, 18.5).fill('#c02428')
  doc.restore()
  // Hard-hat rib highlight bars on top
  doc.rect(cx - 5, cy - 17, 2.2, 11).fill('#f8fafc')
  doc.rect(cx + 2.8, cy - 17, 2.2, 11).fill('#f8fafc')
  // Subtle visor rim
  doc.rect(cx - 19, cy - 1, 38, 2.6).fill('#0f172a')
  // Wordmark overlay
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff').text('HEARTLAND', x + 1, y + 24, { lineBreak: false })
  doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#b91c1c').text('Engineers', x + 29, y + 32, { lineBreak: false })
  doc.restore()
}

function drawNeutralLabMonogram(doc: Doc, x: number, y: number, labName: string): void {
  const initials = labName
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(and|of|the|for)$/i.test(w))
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'LAB'

  doc.save()
  const cx = x + 22
  const cy = y + 23
  doc.circle(cx, cy, 20).fill('#1e3a8a')
  doc.circle(cx, cy, 17).strokeColor('#e2e8f0').lineWidth(1).stroke()
  doc.font('Helvetica-Bold').fontSize(initials.length > 2 ? 9.5 : 11).fillColor('#ffffff').text(initials, cx - 18, cy - 5.5, {
    width: 36,
    align: 'center',
    lineBreak: false
  })
  doc.restore()
}

function drawCertificateLetterhead(doc: Doc, settings: AppSettings, left: number, right: number, contentW: number): void {
  const prof = resolveLabProfile(settings)

  if (prof.logoDataUrl) {
    drawDataUrlImage(doc, prof.logoDataUrl, left + 10, 26, 58, 52)
  } else if (prof.useLegacyCrest) {
    drawHeartlandLogo(doc, left + 12, 26)
  } else {
    drawNeutralLabMonogram(doc, left + 12, 26, prof.name)
  }

  const labHeading = (prof.reportHeader || prof.name).toUpperCase()

  doc.font('Helvetica-Bold').fontSize(12.5).fillColor('#1e3a8a').text(labHeading, left + 82, 30, {
    width: contentW - 82,
    lineBreak: false
  })
  if (prof.tagline) {
    doc.font('Helvetica-Oblique').fontSize(8).fillColor('#1e293b').text(prof.tagline, left + 82, 45, {
      width: contentW - 82,
      lineBreak: false
    })
  }
  doc.moveTo(left + 82, 57).lineTo(left + 402, 57).strokeColor('#475569').lineWidth(0.5).stroke()

  doc.font('Helvetica').fontSize(6.8).fillColor('#1e293b')
  const addrParts = [prof.address, prof.country].filter(Boolean).join(', ')
  if (addrParts) {
    doc.text(addrParts, left + 82, 60, { width: contentW - 82, lineBreak: false })
  }
  const locLine = prof.physicalLocation || (prof.registrationNumber ? `Reg. No: ${prof.registrationNumber}` : '')
  if (locLine) {
    doc.text(locLine, left + 82, 69, { width: contentW - 82, lineBreak: false })
  }
  const contactParts = [
    prof.telephone ? `Tel: ${prof.telephone}` : '',
    prof.email ? `Email: ${prof.email}` : '',
    prof.website ? `Web: ${prof.website}` : ''
  ].filter(Boolean)
  if (contactParts.length > 0) {
    doc.fillColor('#1e3a8a').text(contactParts.join('  ·  '), left + 82, 78, { width: contentW - 82, lineBreak: false })
  }

  doc.moveTo(left, 92).lineTo(right, 92).strokeColor('#0f172a').lineWidth(1.1).stroke()
}

function drawCertificateSignOffAndFooter(
  doc: Doc,
  settings: AppSettings,
  left: number,
  right: number,
  contentW: number,
  startY: number,
  names: {
    preparedBy: string
    reviewedBy: string
    approvedBy: string
    preparedBySignature?: string | null
    checkedBySignature?: string | null
    approvedBySignature?: string | null
    stampDataUrl?: string | null
  }
): void {
  const prof = resolveLabProfile(settings)
  let curY = startY
  if (curY + 135 > doc.page.height - 36) {
    doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
    curY = 48
  }

  const sigY = curY + 24
  const sigCols: { title: string; name: string; cx: number; sig?: string | null; stamp?: string | null }[] = [
    { title: 'Prepared By:', name: (names.preparedBy || '—').toUpperCase(), cx: left + 52, sig: names.preparedBySignature },
    { title: 'Reviewed By:', name: (names.reviewedBy || '—').toUpperCase(), cx: left + contentW / 2, sig: names.checkedBySignature },
    {
      title: 'Approved By:',
      name: (names.approvedBy || '—').toUpperCase(),
      cx: right - 52,
      sig: names.approvedBySignature,
      stamp: names.approvedBy ? names.stampDataUrl : null
    }
  ]

  for (const sc of sigCols) {
    const blockW = 140
    const bx = sc.cx - blockW / 2
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(sc.title, bx, sigY, { width: blockW, align: 'center' })
    if (prof.showSignatures) {
      drawDataUrlImage(doc, sc.sig, sc.cx - 42, sigY + 10, 84, 22)
    }
    if (prof.showStamp) {
      drawDataUrlImage(doc, sc.stamp, sc.cx + 38, sigY - 4, 48, 48)
    }
    doc.moveTo(sc.cx - 34, sigY + 32).lineTo(sc.cx + 34, sigY + 32).strokeColor('#334155').lineWidth(0.6).stroke()
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#0f172a').text(sc.name, bx, sigY + 36, { width: blockW, align: 'center' })
  }

  const notesY = sigY + 58
  const notesX = left + 106
  const notesW = contentW - 106
  doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#0f172a').text('NOTES:', notesX, notesY)
  doc.font('Helvetica').fontSize(6.8).fillColor('#0f172a').text(prof.disclaimer1, notesX, notesY + 9, { width: notesW })
  doc.text(prof.disclaimer2, notesX, notesY + 18, { width: notesW })

  const endY = Math.min(doc.page.height - 40, notesY + 36)
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text('**END OF TEST REPORT**', left, endY, {
    width: contentW,
    align: 'center'
  })
  if (prof.accreditationInfo) {
    doc.text(prof.accreditationInfo, left, endY, { width: contentW, align: 'right' })
  }
}

function formatAggregateCertificateMetric(value: number | null | undefined, decimals = 2): string {
  return value != null && Number.isFinite(value) ? value.toFixed(decimals) : '—'
}

function formatAggregateCertificatePercentMetric(value: number | null | undefined, decimals = 2): string {
  const formatted = formatAggregateCertificateMetric(value, decimals)
  return formatted === '—' ? formatted : `${formatted}%`
}

function currentAggregateResult<T>(test: LabTestDetail | undefined): T | undefined {
  return test?.resultsHistory.find((result) => result.isCurrent)?.results as T | undefined
}

function aggregateMaterialDescription(sample: CoarseAggregateCertificateSample): string {
  const tests = Object.values(sample.tests)
  for (const test of tests) {
    switch (test.testTypeCode) {
      case 'CA_SIEVE_ANALYSIS': {
        const result = currentAggregateResult<AggregateSieveResult>(test)
        if (result?.sampleDescription?.trim()) return result.sampleDescription.trim()
        break
      }
      case 'CA_SPECIFIC_GRAVITY': {
        const result = currentAggregateResult<AggregateSgResult>(test)
        const description = result?.materialDescription?.trim() || result?.sampleDescription?.trim()
        if (description) return description
        break
      }
      case 'CA_ACV':
      case 'CA_AIV': {
        const result = currentAggregateResult<AcvAivResult>(test)
        if (result?.sampleDescription?.trim()) return result.sampleDescription.trim()
        break
      }
      case 'CA_TFV': {
        const result = currentAggregateResult<AggregateTfvResult>(test)
        if (result?.sampleDescription?.trim()) return result.sampleDescription.trim()
        break
      }
      case 'CA_FLAKINESS':
      case 'CA_ELONGATION': {
        const result = currentAggregateResult<ShapeIndexResult>(test)
        if (result?.sampleDescription?.trim()) return result.sampleDescription.trim()
        break
      }
      case 'CA_BULK_DENSITY_VOIDS': {
        const result = currentAggregateResult<BulkDensityVoidsResult>(test)
        if (result?.sampleDescription?.trim()) return result.sampleDescription.trim()
        break
      }
    }
  }
  return sample.sampleDescription.trim() || 'COARSE AGGREGATES'
}

function aggregateSievePassing(sample: CoarseAggregateCertificateSample, sieveSizeMm: number): string {
  const result = currentAggregateResult<AggregateSieveResult>(sample.tests.CA_SIEVE_ANALYSIS)
  const row = result?.rows.find((item) => Math.abs(item.sieveSizeMm - sieveSizeMm) < 0.0001)
  return formatAggregateCertificateMetric(row?.pctPassing)
}

function summarizeAdditionalAggregateTest(test: LabTestDetail): string {
  switch (test.testTypeCode) {
    case 'CA_SPECIFIC_GRAVITY': {
      const result = currentAggregateResult<AggregateSgResult>(test)
      return `Bulk SG OD ${formatAggregateCertificateMetric(result?.averageBulkSgOd, 3)}; SSD ${formatAggregateCertificateMetric(result?.averageBulkSgSsd, 3)}; apparent ${formatAggregateCertificateMetric(result?.averageApparentSg, 3)}; absorption ${formatAggregateCertificateMetric(result?.averageWaterAbsorptionPct)}%`
    }
    case 'CA_ACV':
    case 'CA_AIV': {
      const result = currentAggregateResult<AcvAivResult>(test)
      return `Average ${test.testTypeCode === 'CA_ACV' ? 'ACV' : 'AIV'} ${formatAggregateCertificateMetric(result?.averagePct)}%; spread ${formatAggregateCertificateMetric(result?.spreadPct)}%`
    }
    case 'CA_TFV': {
      const result = currentAggregateResult<AggregateTfvResult>(test)
      return `Dry TFV ${formatAggregateCertificateMetric(result?.dry.tfvKn, 1)} kN; soaked TFV ${formatAggregateCertificateMetric(result?.soaked.tfvKn, 1)} kN; wet/dry ratio ${formatAggregateCertificateMetric(result?.wetDryRatioPct, 1)}%`
    }
    case 'CA_ELONGATION': {
      const result = currentAggregateResult<ShapeIndexResult>(test)
      return `Elongation Index ${formatAggregateCertificateMetric(result?.indexPct)}%`
    }
    case 'CA_MOISTURE_CONTENT': {
      const result = currentAggregateResult<MoistureResult>(test)
      return `Average moisture content ${formatAggregateCertificateMetric(result?.averageMoisturePct)}%`
    }
    case 'CA_BULK_DENSITY_VOIDS': {
      const result = currentAggregateResult<BulkDensityVoidsResult>(test)
      return `Bulk density ${formatAggregateCertificateMetric(result?.averageBulkDensityKgM3, 0)} kg/m³; voids ${formatAggregateCertificateMetric(result?.averageVoidsPct)}%`
    }
    default:
      return '—'
  }
}

function drawAggregateCertificateTableHeader(doc: Doc, left: number, topY: number, contentW: number): number {
  const widths = [100, 150, 55, 55, 55, 55, 105, 147]
  const headerH = 44
  doc.rect(left, topY, contentW, headerH).fill('#f1f1f1').strokeColor('#0f172a').lineWidth(0.7).stroke()

  const drawCell = (text: string, x: number, y: number, width: number, height: number) => {
    doc.font('Helvetica-Bold').fontSize(6.6).fillColor('#0f172a')
    const textH = doc.heightOfString(text, { width: width - 8, align: 'center' })
    doc.text(text, x + 4, y + Math.max(3, (height - textH) / 2), { width: width - 8, align: 'center' })
  }

  let x = left
  drawCell('Sample Name', x, topY, widths[0], headerH)
  x += widths[0]
  doc.moveTo(x, topY).lineTo(x, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
  drawCell('Material Description', x, topY, widths[1], headerH)
  x += widths[1]
  doc.moveTo(x, topY).lineTo(x, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()

  const gradationW = widths.slice(2, 6).reduce((sum, width) => sum + width, 0)
  drawCell('GRADATION (% Passing Sieve mm)\nUNE EN 933-1 AND 2', x, topY, gradationW, 22)
  doc.moveTo(x, topY + 22).lineTo(x + gradationW, topY + 22).strokeColor('#0f172a').lineWidth(0.55).stroke()
  for (let i = 0; i < 4; i++) {
    const width = widths[i + 2]
    drawCell(['63.00', '50.00', '31.50', '22.40'][i], x, topY + 22, width, 22)
    if (i > 0) doc.moveTo(x, topY + 22).lineTo(x, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
    x += width
  }
  doc.moveTo(x, topY).lineTo(x, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
  drawCell('Flakiness Index (FI)\nBS 812:105.1:1989', x, topY, widths[6], headerH)
  x += widths[6]
  doc.moveTo(x, topY).lineTo(x, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
  drawCell('LOS ANGELES ABRASION TEST (LAAV)\nASTM C539-89', x, topY, widths[7], headerH)
  doc.moveTo(left, topY + headerH).lineTo(left + contentW, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
  return topY + headerH
}

function drawAggregateCertificateSummaryRows(
  doc: Doc,
  settings: AppSettings,
  samples: CoarseAggregateCertificateSample[],
  left: number,
  contentW: number,
  startY: number
): number {
  const widths = [100, 150, 55, 55, 55, 55, 105, 147]
  const valuesFor = (sample: CoarseAggregateCertificateSample) => [
    `${sample.sampleReference}\nCOARSE AGGREGATES`,
    aggregateMaterialDescription(sample),
    aggregateSievePassing(sample, 63),
    aggregateSievePassing(sample, 50),
    aggregateSievePassing(sample, 31.5),
    aggregateSievePassing(sample, 22.4),
    formatAggregateCertificatePercentMetric(currentAggregateResult<ShapeIndexResult>(sample.tests.CA_FLAKINESS)?.indexPct),
    formatAggregateCertificatePercentMetric(
      currentAggregateResult<LaAbrasionResult>(sample.tests.CA_LA_ABRASION)?.abrasionLossPct,
      1
    )
  ]

  let curY = startY
  let tableTopY = startY - 44
  for (const sample of samples) {
    const values = valuesFor(sample)
    doc.font('Helvetica').fontSize(7)
    const rowHeight = Math.max(
      32,
      ...values.map((value, index) => doc.heightOfString(value, { width: widths[index] - 8, align: 'center' }) + 10)
    )
    if (curY + rowHeight > doc.page.height - 190) {
      doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(1).stroke()
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
      drawCertificateLetterhead(doc, settings, left, left + contentW, contentW)
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text('TEST REPORT (continued)', left, 101, {
        width: contentW,
        align: 'center'
      })
      curY = drawAggregateCertificateTableHeader(doc, left, 116, contentW)
      tableTopY = curY - 44
    }

    doc.rect(left, curY, contentW, rowHeight).strokeColor('#0f172a').lineWidth(0.55).stroke()
    let x = left
    values.forEach((value, index) => {
      if (index > 0) doc.moveTo(x, curY).lineTo(x, curY + rowHeight).strokeColor('#0f172a').lineWidth(0.55).stroke()
      doc.font('Helvetica').fontSize(7).fillColor('#0f172a')
      const textH = doc.heightOfString(value, { width: widths[index] - 8, align: 'center' })
      doc.text(value, x + 4, curY + Math.max(4, (rowHeight - textH) / 2), { width: widths[index] - 8, align: 'center' })
      x += widths[index]
    })
    curY += rowHeight
  }
  doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(1).stroke()
  return curY
}

function drawAggregateCertificateSignOff(
  doc: Doc,
  settings: AppSettings,
  left: number,
  right: number,
  contentW: number,
  startY: number,
  signOff: ReportSignOff
): void {
  let curY = startY
  if (curY + 137 > doc.page.height - 36) {
    doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
    drawCertificateLetterhead(doc, settings, left, right, contentW)
    curY = 112
  }

  const prof = resolveLabProfile(settings)
  const blockW = 170
  const signatureY = curY + 12
  const signers = [
    { title: 'LABORATORY ANALYST', name: signOff.preparedBy, cx: left + 130, sig: signOff.preparedBySignature, stamp: null },
    {
      title: 'QUALITY MANAGER',
      name: signOff.approvedBy || 'Pending approval',
      cx: right - 130,
      sig: signOff.approvedBySignature,
      stamp: signOff.approvedBy ? signOff.approvedByStamp || signOff.laboratoryStamp : null
    }
  ]
  for (const signer of signers) {
    const x = signer.cx - blockW / 2
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(signer.title, x, signatureY, { width: blockW, align: 'center' })
    if (prof.showSignatures) {
      drawDataUrlImage(doc, signer.sig, signer.cx - 46, signatureY + 11, 92, 24)
    }
    if (prof.showStamp) {
      drawDataUrlImage(doc, signer.stamp, signer.cx + 42, signatureY - 4, 52, 52)
    }
    doc.moveTo(signer.cx - 44, signatureY + 36).lineTo(signer.cx + 44, signatureY + 36).strokeColor('#334155').lineWidth(0.6).stroke()
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#0f172a').text(signer.name || '—', x, signatureY + 41, { width: blockW, align: 'center' })
  }

  const notesY = signatureY + 64
  const notesX = left + 78
  const notesW = contentW - 78
  doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#0f172a').text('NOTES:', notesX, notesY)
  doc.font('Helvetica').fontSize(6.8).fillColor('#0f172a').text(prof.disclaimer1, notesX, notesY + 9, { width: notesW })
  doc.text(prof.disclaimer2, notesX, notesY + 18, { width: notesW })
  if (signOff.notes) {
    doc.font('Helvetica').fontSize(6.8).fillColor('#0f172a').text(`Revision notes: ${signOff.notes}`, notesX, notesY + 28, { width: notesW })
  }
  const endY = Math.min(doc.page.height - 40, notesY + 43)
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text('**END OF TEST REPORT**', left, endY, {
    width: contentW,
    align: 'center'
  })
  if (prof.accreditationInfo) {
    doc.text(prof.accreditationInfo, left, endY, { width: contentW, align: 'right' })
  }
}

export function renderCoarseAggregateCertificatePdf(p: CoarseAggregateCertificatePayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const left = 60
    const right = 782
    const contentW = right - left
    const receivedDates = [...new Set(p.data.samples.map((sample) => sample.receivedAt).filter((value): value is string => Boolean(value)))]
    const samplerNames = [...new Set(p.data.samples.map((sample) => sample.sampledByName).filter((value): value is string => Boolean(value)))]

    drawCertificateLetterhead(doc, p.settings, left, right, contentW)
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(
      `CERTIFICATE No: ${p.signOff.reportReference}`,
      left,
      100,
      { width: contentW, align: 'right', underline: true }
    )

    const metadata: [string, string][] = [
      ['PROJECT:', (p.project.name || '—').toUpperCase()],
      ["CLIENT'S NAME:", (p.clientName || '—').toUpperCase()],
      ["CLIENT'S ADDRESS:", (p.clientAddress?.trim() || p.project.location || '—').toUpperCase()],
      ["CLIENT'S CONTACT:", (p.clientContact?.trim() || '—').toUpperCase()],
      [
        'DATE OF RECEPTION OF SAMPLE:',
        receivedDates.length === 1 ? formatCertificateDate(receivedDates[0]) : receivedDates.length > 1 ? 'MULTIPLE SAMPLE DATES' : '—'
      ],
      ['DATE OF ISSUE OF REPORT:', formatCertificateDate(p.signOff.reportDate)],
      ['QUANTITY OF SAMPLE RECEIVED:', `${p.data.samples.length} COARSE AGGREGATE SAMPLE(S)`],
      ['SAMPLER:', samplerNames.length === 1 ? samplerNames[0].toUpperCase() : samplerNames.length > 1 ? 'MULTIPLE' : 'CLIENT']
    ]

    let curY = 118
    const labelW = 170
    const valueW = contentW - labelW
    for (const [label, value] of metadata) {
      doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#0f172a')
      const height = Math.max(12, doc.heightOfString(value, { width: valueW }) + 2)
      doc.text(label, left, curY, { width: labelW })
      doc.text(value, left + labelW, curY, { width: valueW })
      curY += height
    }

    curY += 8
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text('TEST REPORT', left, curY, {
      width: contentW,
      align: 'center',
      underline: true
    })
    curY += 16
    curY = drawAggregateCertificateTableHeader(doc, left, curY, contentW)
    curY = drawAggregateCertificateSummaryRows(doc, p.settings, p.data.samples, left, contentW, curY)

    if (p.data.supplementaryTests.length > 0) {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
      drawCertificateLetterhead(doc, p.settings, left, right, contentW)
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(
        'ADDITIONAL COARSE AGGREGATE TEST RESULTS',
        left,
        105,
        { width: contentW, align: 'center', underline: true }
      )
      doc.font('Helvetica').fontSize(7).fillColor('#334155').text(
        'Latest QA-approved result per sample and test type.',
        left,
        120,
        { width: contentW, align: 'center' }
      )

      const headers = ['Sample', 'Test', 'Test Reference', 'Standard', 'Test Date', 'Approved Result']
      const widths = [95, 155, 110, 110, 75, 213]
      const rows = p.data.supplementaryTests.map((test) => [
        test.sampleReference,
        test.testTypeName,
        test.testReference,
        `${test.standardCode}:${test.editionYear}`,
        formatCertificateDate(test.testDate),
        summarizeAdditionalAggregateTest(test)
      ])
      drawTable(doc, headers, rows, widths, () => {
        drawCertificateLetterhead(doc, p.settings, left, right, contentW)
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(
          'ADDITIONAL COARSE AGGREGATE TEST RESULTS (CONTINUED)',
          left,
          105,
          { width: contentW, align: 'center', underline: true }
        )
        doc.font('Helvetica').fontSize(7).fillColor('#334155').text(
          'Latest QA-approved result per sample and test type.',
          left,
          120,
          { width: contentW, align: 'center' }
        )
        doc.y = 132
      })
    }

    const footerStart = doc.y > 0 ? Math.max(curY + 8, doc.y + 8) : curY + 8
    drawAggregateCertificateSignOff(doc, p.settings, left, right, contentW, footerStart, p.signOff)
    doc.end()
  })
}

const FINE_AGGREGATE_CERTIFICATE_SIEVE_SIZES = [10, 6.3, 4.75, 3.36, 2.36, 2, 1.18, 1, 0.6, 0.425, 0.3, 0.15, 0.075]

function currentFineAggregateResult<T>(
  sample: FineAggregateCertificateSample,
  testTypeCode: keyof FineAggregateCertificateSample['tests']
): T | undefined {
  const test = sample.tests[testTypeCode]
  return test?.resultsHistory.find((result) => result.isCurrent)?.results as T | undefined
}

function fineAggregateMaterialDescription(sample: FineAggregateCertificateSample): string {
  const sieve = currentFineAggregateResult<AggregateSieveResult>(sample, 'FA_SIEVE_ANALYSIS')
  const specificGravity = currentFineAggregateResult<AggregateSgResult>(sample, 'FA_SPECIFIC_GRAVITY')
  const passing = currentFineAggregateResult<AggregatePassing0063Result>(sample, 'FA_PASSING_0063')
  return (
    sieve?.sampleDescription?.trim() ||
    specificGravity?.materialDescription?.trim() ||
    specificGravity?.sampleDescription?.trim() ||
    passing?.sampleDescription?.trim() ||
    sample.sampleDescription.trim() ||
    'FINE AGGREGATE'
  )
}

function fineAggregateSievePassing(sample: FineAggregateCertificateSample, sieveSizeMm: number): string {
  const result = currentFineAggregateResult<AggregateSieveResult>(sample, 'FA_SIEVE_ANALYSIS')
  const row = result?.rows.find((item) => Math.abs(item.sieveSizeMm - sieveSizeMm) < 0.0001)
  return formatAggregateCertificateMetric(row?.pctPassing)
}

function drawFineAggregateSection(
  doc: Doc,
  settings: AppSettings,
  left: number,
  right: number,
  contentW: number,
  title: string,
  headers: string[],
  rows: string[][],
  widths: number[]
): void {
  const drawContinuation = () => {
    drawCertificateLetterhead(doc, settings, left, right, contentW)
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(`${title} (CONTINUED)`, left, 105, {
      width: contentW,
      align: 'center',
      underline: true
    })
    doc.y = 124
  }

  if (doc.y + 52 > doc.page.height - 80) {
    doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
    drawContinuation()
  } else {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(title, 42)
    doc.moveDown(0.35)
  }
  drawTable(doc, headers, rows, widths, drawContinuation)
}

export function renderFineAggregateCertificatePdf(p: FineAggregateCertificatePayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const left = 60
    const right = 782
    const contentW = right - left
    const receivedDates = [...new Set(p.data.samples.map((sample) => sample.receivedAt).filter((value): value is string => Boolean(value)))]
    const samplerNames = [...new Set(p.data.samples.map((sample) => sample.sampledByName).filter((value): value is string => Boolean(value)))]

    drawCertificateLetterhead(doc, p.settings, left, right, contentW)
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(
      `CERTIFICATE No: ${p.signOff.reportReference}`,
      left,
      100,
      { width: contentW, align: 'right', underline: true }
    )

    const metadata: [string, string][] = [
      ['PROJECT:', (p.project.name || '—').toUpperCase()],
      ["CLIENT'S NAME:", (p.clientName || '—').toUpperCase()],
      ["CLIENT'S ADDRESS:", (p.clientAddress?.trim() || p.project.location || '—').toUpperCase()],
      ["CLIENT'S CONTACT:", (p.clientContact?.trim() || '—').toUpperCase()],
      [
        'DATE OF RECEPTION OF SAMPLE:',
        receivedDates.length === 1 ? formatCertificateDate(receivedDates[0]) : receivedDates.length > 1 ? 'MULTIPLE SAMPLE DATES' : '—'
      ],
      ['DATE OF ISSUE OF REPORT:', formatCertificateDate(p.signOff.reportDate)],
      ['QUANTITY OF SAMPLE RECEIVED:', `${p.data.samples.length} FINE AGGREGATE SAMPLE(S)`],
      ['SAMPLER:', samplerNames.length === 1 ? samplerNames[0].toUpperCase() : samplerNames.length > 1 ? 'MULTIPLE' : 'CLIENT']
    ]

    let curY = 118
    const labelW = 170
    const valueW = contentW - labelW
    for (const [label, value] of metadata) {
      doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#0f172a')
      const height = Math.max(12, doc.heightOfString(value, { width: valueW }) + 2)
      doc.text(label, left, curY, { width: labelW })
      doc.text(value, left + labelW, curY, { width: valueW })
      curY += height
    }

    curY += 8
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text('TEST REPORT', left, curY, {
      width: contentW,
      align: 'center',
      underline: true
    })
    doc.y = curY + 16

    const gradationWidths = [90, 130, ...FINE_AGGREGATE_CERTIFICATE_SIEVE_SIZES.map(() => 38), 44]
    const gradationHeaders = [
      'Sample',
      'Material',
      ...FINE_AGGREGATE_CERTIFICATE_SIEVE_SIZES.map((size) => String(size)),
      'FM'
    ]
    const gradationRows = p.data.samples.map((sample) => {
      const result = currentFineAggregateResult<AggregateSieveResult>(sample, 'FA_SIEVE_ANALYSIS')
      return [
        sample.sampleReference,
        fineAggregateMaterialDescription(sample),
        ...FINE_AGGREGATE_CERTIFICATE_SIEVE_SIZES.map((size) => fineAggregateSievePassing(sample, size)),
        formatAggregateCertificateMetric(result?.finenessModulus)
      ]
    })
    drawFineAggregateSection(
      doc,
      p.settings,
      left,
      right,
      contentW,
      'GRADATION (% PASSING SIEVE)',
      gradationHeaders,
      gradationRows,
      gradationWidths
    )

    const physicalWidths = [90, 110, 58, 58, 56, 48, 48, 48, 56, 50, 55, 81]
    const physicalRows = p.data.samples.map((sample) => {
      const specificGravity = currentFineAggregateResult<AggregateSgResult>(sample, 'FA_SPECIFIC_GRAVITY')
      const moisture = currentFineAggregateResult<MoistureResult>(sample, 'FA_MOISTURE_CONTENT')
      const siltClay = currentFineAggregateResult<SiltClayResult>(sample, 'FA_SILT_CLAY')
      const passing = currentFineAggregateResult<AggregatePassing0063Result>(sample, 'FA_PASSING_0063')
      const bulking = currentFineAggregateResult<SandBulkingResult>(sample, 'FA_BULKING')
      const organic = currentFineAggregateResult<OrganicImpuritiesResult>(sample, 'FA_ORGANIC_IMPURITIES')
      return [
        sample.sampleReference,
        fineAggregateMaterialDescription(sample),
        formatAggregateCertificatePercentMetric(passing?.averagePctPassing0063),
        formatAggregateCertificatePercentMetric(passing?.averagePctRetained0063),
        formatAggregateCertificatePercentMetric(siltClay?.averagePctFiner75Um),
        formatAggregateCertificateMetric(specificGravity?.averageBulkSgOd, 3),
        formatAggregateCertificateMetric(specificGravity?.averageBulkSgSsd, 3),
        formatAggregateCertificateMetric(specificGravity?.averageApparentSg, 3),
        formatAggregateCertificatePercentMetric(specificGravity?.averageWaterAbsorptionPct),
        formatAggregateCertificatePercentMetric(moisture?.averageMoisturePct),
        formatAggregateCertificatePercentMetric(bulking?.averageBulkingPct),
        organic?.qualitativeSummary || '—'
      ]
    })
    drawFineAggregateSection(
      doc,
      p.settings,
      left,
      right,
      contentW,
      'FINES AND PHYSICAL PROPERTIES',
      [
        'Sample',
        'Material',
        'Pass 0.063',
        'Ret. 0.063',
        'Silt/Clay',
        'SG Dry',
        'SG SSD',
        'SG App.',
        'Absorp.',
        'Moisture',
        'Bulking',
        'Inorganic impurities'
      ],
      physicalRows,
      physicalWidths
    )

    const alkaliRows = p.data.samples.map((sample) => [sample.sampleReference, '—', '—'])
    drawFineAggregateSection(
      doc,
      p.settings,
      left,
      right,
      contentW,
      'ALKALI REACTIVITY (NO MATCHING APP TEST)',
      ['Sample', 'Average length change', 'Average expansion (%)'],
      alkaliRows,
      [130, 314, 314]
    )

    const unavailableWidths = [90, 90, 78, 78, 78, 45, 70, 70, 80, 79]
    const unavailableRows = p.data.samples.map((sample) => [sample.sampleReference, ...unavailableWidths.slice(1).map(() => '—')])
    drawFineAggregateSection(
      doc,
      p.settings,
      left,
      right,
      contentW,
      'OTHER WORKBOOK FIELDS NOT CAPTURED BY CURRENT APP TESTS',
      [
        'Sample',
        'Clay/friable',
        'Acid sulfate',
        'Sulphur comp.',
        'Chloride',
        'pH',
        'Loose bulk',
        'Rodded bulk',
        'Sand equiv.',
        'Swell (%)'
      ],
      unavailableRows,
      unavailableWidths
    )

    doc.font('Helvetica').fontSize(7).fillColor('#475569').text(
      '— indicates no matching current QA-approved result is available in this app.',
      42
    )
    drawAggregateCertificateSignOff(doc, p.settings, left, right, contentW, doc.y + 8, p.signOff)
    doc.end()
  })
}

function fmtSummaryNum(value: number | null | undefined, decimals = 1): string {
  return value != null && Number.isFinite(value) ? value.toFixed(decimals) : '—'
}

function fmtSummaryPassing(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  if (Math.abs(value - 100) < 0.05) return '100'
  return value.toFixed(1)
}

function summarizeNonSoilTestForCertificate(test: LabTestDetail | FieldTestDetail): string {
  const res = test.resultsHistory.find((r) => r.isCurrent)?.results as Record<string, unknown> | undefined
  if (!res) return '—'
  if ('readings' in res || test.testTypeCode === 'DCP' || test.testTypeCode === 'SPT' || test.testTypeCode === 'FDT' || test.testTypeCode === 'REBOUND_HAMMER') {
    if (test.testTypeCode === 'DCP') {
      const r = res as unknown as DcpResult
      const dcps = (r.points ?? []).map((pt) => pt.averageDpiMmPerBlow).filter((v): v is number => v != null)
      const avg = dcps.length > 0 ? dcps.reduce((a, b) => a + b, 0) / dcps.length : r.averageDpiMmPerBlow
      return avg != null ? `Mean DPI ${avg.toFixed(2)} mm/blow` : 'Calculated'
    }
    if (test.testTypeCode === 'SPT') {
      const r = res as unknown as SptResult
      return `N=${r.measuredN ?? '—'}, N60=${r.n60 ?? '—'}`
    }
    if (test.testTypeCode === 'FDT') {
      const r = res as unknown as FdtResult
      return r.statistics?.meanCompactionPct != null
        ? `Mean RC ${r.statistics.meanCompactionPct.toFixed(2)}% (${r.statistics.status ?? '—'})`
        : r.compactionPct != null
          ? `RC ${r.compactionPct.toFixed(1)}%`
          : 'Calculated'
    }
    if (test.testTypeCode === 'REBOUND_HAMMER') {
      const r = res as unknown as ReboundHammerResult
      return `Corrected R = ${r.correctedReboundNumber ?? '—'}`
    }
  }
  switch (test.testTypeCode) {
    case 'CUBE_CRUSHING': {
      const r = res as unknown as CubeCrushingResult
      return `Avg ${fmtSummaryNum(r.averageStrengthMpa, 2)} MPa (${r.concreteGrade})`
    }
    case 'CA_ACV':
    case 'CA_AIV':
      return `Avg ${fmtSummaryNum((res as unknown as AcvAivResult).averagePct, 2)}%`
    case 'CA_TFV': {
      const r = res as unknown as AggregateTfvResult
      return `Dry ${fmtSummaryNum(r.dry?.tfvKn, 1)} kN / Soaked ${fmtSummaryNum(r.soaked?.tfvKn, 1)} kN`
    }
    case 'CA_FLAKINESS':
    case 'CA_ELONGATION':
      return `${fmtSummaryNum((res as unknown as ShapeIndexResult).indexPct, 2)}%`
    case 'CA_LA_ABRASION':
      return `Loss ${fmtSummaryNum((res as unknown as LaAbrasionResult).abrasionLossPct, 1)}%`
    case 'CA_SPECIFIC_GRAVITY':
      return `SSD ${fmtSummaryNum((res as unknown as AggregateSgResult).averageBulkSgSsd, 3)}`
    default:
      return `${test.testTypeName} calculated`
  }
}

function drawSummaryCell(
  doc: Doc,
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts?: { fontSize?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; color?: string; padX?: number }
): void {
  const padX = opts?.padX ?? 1.5
  const fontSize = opts?.fontSize ?? 5.4
  doc.font(opts?.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize).fillColor(opts?.color ?? '#0f172a')
  const innerW = Math.max(4, width - padX * 2)
  const textH = doc.heightOfString(text, { width: innerW, align: opts?.align ?? 'center' })
  const textY = y + Math.max(1.5, (height - Math.min(textH, height - 2)) / 2)
  doc.text(text, x + padX, textY, {
    width: innerW,
    height: Math.max(8, height - 2),
    align: opts?.align ?? 'center',
    ellipsis: true
  })
}

function drawSummaryReportTableHeader(doc: Doc, left: number, topY: number, contentW: number): {
  nextY: number
  widths: number[]
} {
  // 33 columns summing strictly to 794.0 pt on Landscape A4 (left=24..right=818)
  const widths = [
    16, 46, 76,
    19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5,
    24, 24, 24, 22,
    22, 22, 22, 22, 24, 22,
    28, 34,
    26,
    28
  ]
  const h1 = 18
  const h2 = 18
  const h3 = 11
  const totalH = h1 + h2 + h3

  doc.rect(left, topY, contentW, totalH).fill('#f1f5f9').strokeColor('#0f172a').lineWidth(0.75).stroke()

  const colX: number[] = []
  let acc = left
  for (const w of widths) {
    colX.push(acc)
    acc += w
  }

  // Row 1 group boxes
  const psdStart = colX[3]
  const psdW = widths.slice(3, 23).reduce((s, w) => s + w, 0) // 406
  const attStart = colX[23]
  const attW = widths.slice(23, 29).reduce((s, w) => s + w, 0) // 134
  const aashtoStart = colX[29]
  const aashtoW = widths[29] + widths[30] // 62
  const nmcStart = colX[31]
  const nmcW = widths[31] // 26
  const uscsStart = colX[32]
  const uscsW = widths[32] // 28

  // Vertical spans for No, Location, Description, USCS
  for (const i of [0, 1, 2]) {
    if (i > 0) doc.moveTo(colX[i], topY).lineTo(colX[i], topY + totalH).strokeColor('#0f172a').lineWidth(0.5).stroke()
  }
  doc.moveTo(psdStart, topY).lineTo(psdStart, topY + totalH).strokeColor('#0f172a').lineWidth(0.6).stroke()
  doc.moveTo(attStart, topY).lineTo(attStart, topY + totalH).strokeColor('#0f172a').lineWidth(0.6).stroke()
  doc.moveTo(aashtoStart, topY).lineTo(aashtoStart, topY + totalH).strokeColor('#0f172a').lineWidth(0.6).stroke()
  doc.moveTo(nmcStart, topY).lineTo(nmcStart, topY + totalH).strokeColor('#0f172a').lineWidth(0.6).stroke()
  doc.moveTo(uscsStart, topY).lineTo(uscsStart, topY + totalH).strokeColor('#0f172a').lineWidth(0.6).stroke()

  // Horizontal line below Group Title row (only from PSD to NMC; No/Location/Desc and USCS span full header)
  doc.moveTo(psdStart, topY + h1).lineTo(uscsStart, topY + h1).strokeColor('#0f172a').lineWidth(0.5).stroke()
  // Horizontal line below Subheader label row
  doc.moveTo(psdStart, topY + h1 + h2).lineTo(uscsStart, topY + h1 + h2).strokeColor('#0f172a').lineWidth(0.5).stroke()

  // Internal column dividers across row 2 & 3
  for (let i = 4; i < 32; i++) {
    if (i === 23 || i === 29 || i === 31) continue
    doc.moveTo(colX[i], topY + h1).lineTo(colX[i], topY + totalH).strokeColor('#0f172a').lineWidth(0.45).stroke()
  }

  // Row 1 Labels
  drawSummaryCell(doc, 'No', colX[0], topY, widths[0], totalH, { bold: true, fontSize: 5.8 })
  drawSummaryCell(doc, 'Location', colX[1], topY, widths[1], totalH, { bold: true, fontSize: 6.0 })
  drawSummaryCell(doc, 'Description', colX[2], topY, widths[2], totalH, { bold: true, fontSize: 6.0 })
  drawSummaryCell(doc, 'PARTICLE SIZE DISTRIBUTION\nBS EN ISO 17892-4', psdStart, topY, psdW, h1, { bold: true, fontSize: 5.8 })
  drawSummaryCell(doc, 'ATTERBERG LIMITS\nBS EN ISO 17892-12-2018', attStart, topY, attW, h1, { bold: true, fontSize: 5.6 })
  drawSummaryCell(doc, 'AASHTO T 19', aashtoStart, topY, aashtoW, h1, { bold: true, fontSize: 5.4 })
  drawSummaryCell(doc, 'BS 1377\nPart 2', nmcStart, topY, nmcW, h1, { bold: true, fontSize: 4.8 })
  drawSummaryCell(doc, 'USCS', uscsStart, topY, uscsW, totalH, { bold: true, fontSize: 5.8 })

  // Row 2 Sub-labels
  const subLabels = [
    ...SUMMARY_SIEVE_SIZES_MM.map((s) => String(s)),
    'GRAVEL', 'SAND', 'FINES', 'GM',
    'LL', 'PL', 'PI', 'LS', 'PM', 'SP',
    'BD', 'BD\nUNDIST.',
    'NMC'
  ]
  for (let i = 0; i < subLabels.length; i++) {
    const ci = i + 3
    drawSummaryCell(doc, subLabels[i], colX[ci], topY + h1, widths[ci], h2, {
      bold: true,
      fontSize: subLabels[i].length > 5 ? 4.8 : 5.2,
      padX: 0.8
    })
  }

  // Row 3 Units
  const unitLabels = [
    ...SUMMARY_SIEVE_SIZES_MM.map(() => '(%)'),
    '(%)', '(%)', '(%)', '',
    '(%)', '(%)', '(%)', '(%)', '', '',
    'kg/m³', 'kg/m³',
    '(%)'
  ]
  for (let i = 0; i < unitLabels.length; i++) {
    const ci = i + 3
    if (unitLabels[i]) {
      drawSummaryCell(doc, unitLabels[i], colX[ci], topY + h1 + h2, widths[ci], h3, {
        bold: false,
        fontSize: 4.6,
        padX: 0.5,
        color: '#334155'
      })
    }
  }

  return { nextY: topY + totalH, widths }
}

function drawSummaryReportMeta(
  doc: Doc,
  p: SoilSummaryPayload,
  left: number,
  contentW: number,
  startY: number
): number {
  const allSoilTests = p.data.samples.flatMap((s) => Object.values(s.tests).filter((t): t is LabTestDetail => Boolean(t)))
  const allTests = [...allSoilTests, ...(p.extraLabTests ?? []), ...(p.extraFieldTests ?? [])]
  const methods = [...new Set(allTests.map((t) => `${t.standardCode}:${t.editionYear}`))].slice(0, 3)
  const receivedDates = [...new Set(p.data.samples.map((s) => s.receivedAt).filter((v): v is string => Boolean(v)))]
  const samplers = [...new Set(p.data.samples.map((s) => s.sampledByName).filter((v): v is string => Boolean(v)))]

  const certNo = (p.certificateNo?.trim() || p.signOff.reportReference).toUpperCase()
  const testMethod = (p.testMethod?.trim() || (methods.length > 0 ? methods.join(', ') : 'BS 1377: PART 2:2022')).toUpperCase()
  const receptionStr = p.sampleReceptionDate?.trim()
    ? formatCertificateDate(p.sampleReceptionDate.trim())
    : receivedDates.length === 1
      ? formatCertificateDate(receivedDates[0])
      : receivedDates.length > 1
        ? 'MULTIPLE SAMPLE DATES'
        : '—'
  const qtyStr = (
    p.quantityReceived?.trim() ||
    (p.data.samples.length > 0 ? `${p.data.samples.length} SAMPLE${p.data.samples.length === 1 ? '' : 'S'}` : `${allTests.length} TEST${allTests.length === 1 ? '' : 'S'}`)
  ).toUpperCase()
  const samplerStr = (p.sampler?.trim() || (samplers.length === 1 ? samplers[0] : samplers.length > 1 ? 'MULTIPLE' : 'CLIENT')).toUpperCase()

  const leftRows: [string, string][] = [
    ['PROJECT NAME:', (p.project.name || '—').toUpperCase()],
    ["CLIENT'S NAME:", (p.clientName || '—').toUpperCase()],
    ["CLIENT'S CONTACT:", (p.clientContact?.trim() || '—').toUpperCase()],
    ["CLIENT'S ADDRESS:", (p.clientAddress?.trim() || p.project.location || '—').toUpperCase()],
    ['TEST METHOD:', testMethod]
  ]
  const rightRows: [string, string][] = [
    ['CERTIFICATE NO.:', certNo],
    ['DATE OF ISSUE OF REPORT:', formatCertificateDate(p.signOff.reportDate)],
    ['DATE OF RECEPTION OF SAMPLE:', receptionStr],
    ['QUANTITY OF SAMPLE RECEIVED:', qtyStr],
    ['SAMPLER:', samplerStr]
  ]

  let curY = startY
  const leftLabelW = 104
  const leftValW = 368
  const rightX = left + 484
  const rightLabelW = 166
  const rightValW = contentW - 484 - rightLabelW

  for (let i = 0; i < leftRows.length; i++) {
    const [lk, lv] = leftRows[i]
    const [rk, rv] = rightRows[i]
    doc.font('Helvetica-Bold').fontSize(7.0).fillColor('#0f172a')
    const lh = doc.heightOfString(lv, { width: leftValW })
    const rh = doc.heightOfString(rv, { width: rightValW })
    const rowH = Math.max(11.5, lh + 2, rh + 2)

    doc.text(lk, left, curY, { width: leftLabelW })
    doc.font('Helvetica').fontSize(7.0).text(lv, left + leftLabelW, curY, { width: leftValW })

    doc.font('Helvetica-Bold').fontSize(7.0).text(rk, rightX, curY, { width: rightLabelW })
    doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.0).text(rv, rightX + rightLabelW, curY, {
      width: rightValW,
      underline: i === 0
    })

    curY += rowH
  }
  return curY + 4
}

export function renderSoilSummaryPdf(p: SoilSummaryPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 24, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const left = 24
    const right = 818
    const contentW = right - left // 794 pt
    const maxTableBottomY = doc.page.height - 40
    const prof = resolveLabProfile(p.settings)

    drawCertificateLetterhead(doc, p.settings, left, right, contentW)
    let curY = drawSummaryReportMeta(doc, p, left, contentW, 97)

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a').text('TEST REPORT', left, curY, {
      width: contentW,
      align: 'center',
      underline: true
    })
    curY += 14

    // 1. Primary 33-Column Summary Sheet Table (matches Excel TEST REPORT Summary Sheet)
    if (p.data.samples.length > 0) {
      let headerState = drawSummaryReportTableHeader(doc, left, curY, contentW)
      let tableTopY = curY
      curY = headerState.nextY

      p.data.samples.forEach((sample, idx) => {
        const c = sample.computed
        const attNp = c.nonPlastic === true
        const cells = [
          String(idx + 1),
          c.locationLabel,
          c.materialDescription,
          ...SUMMARY_SIEVE_SIZES_MM.map((mm) => fmtSummaryPassing(c.sievePassingByMm[mm])),
          fmtSummaryNum(c.gravelPct, 1),
          fmtSummaryNum(c.sandPct, 1),
          fmtSummaryNum(c.finesPct, 1),
          fmtSummaryNum(c.gradingModulus, 2),
          attNp ? 'NP' : fmtSummaryNum(c.llPct, 1),
          attNp ? 'NP' : fmtSummaryNum(c.plPct, 1),
          attNp ? 'NP' : fmtSummaryNum(c.piPct, 1),
          attNp ? 'NP' : fmtSummaryNum(c.lsPct, 1),
          attNp ? '—' : fmtSummaryNum(c.pm, 0),
          attNp ? '—' : fmtSummaryNum(c.sp, 0),
          fmtSummaryNum(c.bdKgM3, 1),
          fmtSummaryNum(c.bdUndisturbedKgM3, 1),
          fmtSummaryNum(c.nmcPct, 1),
          c.uscsSymbol ?? '—'
        ]

        doc.font('Helvetica').fontSize(5.4)
        const locH = doc.heightOfString(cells[1], { width: headerState.widths[1] - 3 })
        const descH = doc.heightOfString(cells[2], { width: headerState.widths[2] - 3 })
        const rowH = Math.max(16, Math.min(34, Math.max(locH, descH) + 6))

        if (curY + rowH > maxTableBottomY) {
          doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(0.9).stroke()
          doc.addPage({ size: 'A4', layout: 'landscape', margin: 24 })
          drawCertificateLetterhead(doc, p.settings, left, right, contentW)
          doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text('TEST REPORT (CONTINUED)', left, 98, {
            width: contentW,
            align: 'center',
            underline: true
          })
          tableTopY = 113
          headerState = drawSummaryReportTableHeader(doc, left, tableTopY, contentW)
          curY = headerState.nextY
        }

        if (idx % 2 === 1) {
          doc.rect(left, curY, contentW, rowH).fill('#f8fafc')
        }
        doc.rect(left, curY, contentW, rowH).strokeColor('#0f172a').lineWidth(0.45).stroke()

        let cx = left
        cells.forEach((val, colIdx) => {
          const cw = headerState.widths[colIdx]
          if (colIdx > 0) doc.moveTo(cx, curY).lineTo(cx, curY + rowH).strokeColor('#0f172a').lineWidth(0.45).stroke()
          drawSummaryCell(doc, val, cx, curY, cw, rowH, {
            fontSize: colIdx >= 3 && colIdx <= 18 ? 5.2 : 5.4,
            bold: colIdx === 0 || colIdx === 32,
            align: colIdx === 1 || colIdx === 2 ? 'left' : 'center',
            padX: colIdx >= 3 && colIdx <= 28 ? 0.8 : 1.8
          })
          cx += cw
        })
        curY += rowH
      })

      doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(0.95).stroke()
      curY += 10
    }

    // 2. Optional Compaction, CBR, Particle Density & UCS Summary Table (only when project has those tests)
    const compSamples = p.data.samples.filter(
      (s) => s.tests.PROCTOR || s.tests.CBR || s.tests.SPECIFIC_GRAVITY || s.tests.UCS
    )
    if (p.data.hasCompactionOrStrengthData && compSamples.length > 0) {
      const compWidths = [20, 64, 114, 62, 48, 68, 68, 68, 68, 52, 54, 54, 54] // sums to 794 pt
      const compHeaders = [
        'No',
        'Location',
        'Material Description',
        'MDD\n(kg/m³)',
        'OMC\n(%)',
        'CBR @ 98%\n(%)',
        'CBR @ 95%\n(%)',
        'CBR @ 93%\n(%)',
        'Reported CBR\n(%)',
        'Swell\n(%)',
        'Gs\n(Mg/m³)',
        'ρs\n(kg/m³)',
        'UCS qu\n(kPa)'
      ]

      const drawCompHeader = (topY: number): number => {
        const hh = 24
        doc.rect(left, topY, contentW, hh).fill('#f1f5f9').strokeColor('#0f172a').lineWidth(0.75).stroke()
        let x = left
        compHeaders.forEach((lbl, i) => {
          if (i > 0) doc.moveTo(x, topY).lineTo(x, topY + hh).strokeColor('#0f172a').lineWidth(0.45).stroke()
          drawSummaryCell(doc, lbl, x, topY, compWidths[i], hh, { bold: true, fontSize: 5.7 })
          x += compWidths[i]
        })
        return topY + hh
      }

      if (curY + 52 > maxTableBottomY) {
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 24 })
        drawCertificateLetterhead(doc, p.settings, left, right, contentW)
        curY = 98
      }

      doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#0f172a').text(
        'COMPACTION, CBR, PARTICLE DENSITY & STRENGTH SUMMARY',
        left,
        curY,
        { width: contentW, align: 'left' }
      )
      curY += 11
      let compTableTop = curY
      curY = drawCompHeader(curY)

      compSamples.forEach((sample, idx) => {
        const c = sample.computed
        const rowVals = [
          String(idx + 1),
          c.locationLabel,
          c.materialDescription,
          fmtSummaryNum(c.mddKgM3, 1),
          fmtSummaryNum(c.omcPct, 1),
          fmtSummaryNum(c.cbr98Pct, 1),
          fmtSummaryNum(c.cbr95Pct, 1),
          fmtSummaryNum(c.cbr93Pct, 1),
          fmtSummaryNum(c.reportedCbrPct, 1),
          fmtSummaryNum(c.swellPct, 2),
          fmtSummaryNum(c.particleDensityGs, 3),
          fmtSummaryNum(c.particleDensityKgM3, 1),
          fmtSummaryNum(c.ucsPeakKpa, 1)
        ]
        doc.font('Helvetica').fontSize(5.8)
        const descH = doc.heightOfString(rowVals[2], { width: compWidths[2] - 4 })
        const rowH = Math.max(16, Math.min(30, descH + 6))

        if (curY + rowH > maxTableBottomY) {
          doc.rect(left, compTableTop, contentW, curY - compTableTop).strokeColor('#0f172a').lineWidth(0.9).stroke()
          doc.addPage({ size: 'A4', layout: 'landscape', margin: 24 })
          drawCertificateLetterhead(doc, p.settings, left, right, contentW)
          doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#0f172a').text(
            'COMPACTION, CBR, PARTICLE DENSITY & STRENGTH SUMMARY (CONTINUED)',
            left,
            98
          )
          compTableTop = 110
          curY = drawCompHeader(compTableTop)
        }

        if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f8fafc')
        doc.rect(left, curY, contentW, rowH).strokeColor('#0f172a').lineWidth(0.45).stroke()
        let cx = left
        rowVals.forEach((val, colIdx) => {
          const cw = compWidths[colIdx]
          if (colIdx > 0) doc.moveTo(cx, curY).lineTo(cx, curY + rowH).strokeColor('#0f172a').lineWidth(0.45).stroke()
          drawSummaryCell(doc, val, cx, curY, cw, rowH, {
            fontSize: 5.8,
            bold: colIdx === 0 || colIdx === 8,
            align: colIdx === 1 || colIdx === 2 ? 'left' : 'center',
            padX: 2
          })
          cx += cw
        })
        curY += rowH
      })
      doc.rect(left, compTableTop, contentW, curY - compTableTop).strokeColor('#0f172a').lineWidth(0.95).stroke()
      curY += 10
    }

    // 3. Optional Field / Non-Soil Tests Table (when consolidated project includes them)
    const extraTests: { ref: string; type: string; target: string; standard: string; date: string; summary: string; status: string }[] = [
      ...(p.extraLabTests ?? []).map((t) => ({
        ref: t.testReference,
        type: t.testTypeName,
        target: t.sampleReference,
        standard: `${t.standardCode}:${t.editionYear}`,
        date: formatCertificateDate(t.testDate),
        summary: summarizeNonSoilTestForCertificate(t),
        status: t.status
      })),
      ...(p.extraFieldTests ?? []).map((t) => ({
        ref: t.testReference,
        type: t.testTypeName,
        target: t.boreholeReference ? `${t.locationName} / ${t.boreholeReference}` : t.locationName,
        standard: `${t.standardCode}:${t.editionYear}`,
        date: formatCertificateDate(t.testDate),
        summary: summarizeNonSoilTestForCertificate(t),
        status: t.status
      }))
    ]
    if (extraTests.length > 0) {
      const extWidths = [88, 140, 128, 92, 62, 214, 70] // sums to 794 pt
      const extHeaders = ['Test Ref', 'Test Type', 'Location / Sample', 'Standard', 'Test Date', 'Summary Result', 'Status']
      const drawExtHeader = (topY: number): number => {
        const hh = 18
        doc.rect(left, topY, contentW, hh).fill('#f1f5f9').strokeColor('#0f172a').lineWidth(0.75).stroke()
        let x = left
        extHeaders.forEach((lbl, i) => {
          if (i > 0) doc.moveTo(x, topY).lineTo(x, topY + hh).strokeColor('#0f172a').lineWidth(0.45).stroke()
          drawSummaryCell(doc, lbl, x, topY, extWidths[i], hh, { bold: true, fontSize: 6.0 })
          x += extWidths[i]
        })
        return topY + hh
      }

      if (curY + 46 > maxTableBottomY) {
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 24 })
        drawCertificateLetterhead(doc, p.settings, left, right, contentW)
        curY = 98
      }
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#0f172a').text('ADDITIONAL FIELD & MATERIAL TEST RESULTS', left, curY)
      curY += 11
      let extTop = curY
      curY = drawExtHeader(curY)
      extraTests.forEach((item, idx) => {
        const vals = [item.ref, item.type, item.target, item.standard, item.date, item.summary, item.status]
        const rowH = 16
        if (curY + rowH > maxTableBottomY) {
          doc.rect(left, extTop, contentW, curY - extTop).strokeColor('#0f172a').lineWidth(0.9).stroke()
          doc.addPage({ size: 'A4', layout: 'landscape', margin: 24 })
          drawCertificateLetterhead(doc, p.settings, left, right, contentW)
          doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#0f172a').text('ADDITIONAL FIELD & MATERIAL TEST RESULTS (CONTINUED)', left, 98)
          extTop = 110
          curY = drawExtHeader(extTop)
        }
        if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f8fafc')
        doc.rect(left, curY, contentW, rowH).strokeColor('#0f172a').lineWidth(0.45).stroke()
        let cx = left
        vals.forEach((val, colIdx) => {
          const cw = extWidths[colIdx]
          if (colIdx > 0) doc.moveTo(cx, curY).lineTo(cx, curY + rowH).strokeColor('#0f172a').lineWidth(0.45).stroke()
          drawSummaryCell(doc, val, cx, curY, cw, rowH, {
            fontSize: 5.8,
            align: colIdx === 0 || colIdx === 4 || colIdx === 6 ? 'center' : 'left',
            padX: 3
          })
          cx += cw
        })
        curY += rowH
      })
      doc.rect(left, extTop, contentW, curY - extTop).strokeColor('#0f172a').lineWidth(0.95).stroke()
      curY += 10
    }

    // 4. Keys Legend Section (matching Summary Sheet)
    const leftKeys: [string, string][] = [
      ['LL', 'Liquid Limit'],
      ['PL', 'Plastic Limit'],
      ['PI', 'Plasticity Index'],
      ['LS', 'Linear Shrinkage'],
      ['GM', 'Grading Modulus'],
      ['NMC', 'Natural Moisture Content']
    ]
    const rightKeys: [string, string][] = [
      ...p.data.uscsLegend.map((u) => [u.symbol, u.groupName] as [string, string]),
      ['SP', 'Shrinkage Product'],
      ['PM', 'Plastic Modulus'],
      ['BD', 'Bulk Density'],
      ['USCS', 'Unified Soil Classification System'],
      ...(p.data.hasCompactionOrStrengthData
        ? ([
            ['MDD', 'Maximum Dry Density'],
            ['OMC', 'Optimum Moisture Content']
          ] as [string, string][])
        : [])
    ]
    const keyRowsCount = Math.max(leftKeys.length, rightKeys.length)
    const keysHeight = 14 + keyRowsCount * 9.5 + 8
    const footerHeight = 122

    if (curY + keysHeight + footerHeight > doc.page.height - 20) {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 24 })
      drawCertificateLetterhead(doc, p.settings, left, right, contentW)
      curY = 102
    }

    doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#0f172a').text('Keys:', left + 18, curY)
    curY += 11
    for (let i = 0; i < keyRowsCount; i++) {
      const lk = leftKeys[i]
      const rk = rightKeys[i]
      if (lk) {
        doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#0f172a').text(lk[0], left + 18, curY, { width: 32 })
        doc.font('Helvetica').fontSize(6.5).fillColor('#334155').text(lk[1], left + 52, curY, { width: 190 })
      }
      if (rk) {
        doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#0f172a').text(rk[0], left + 275, curY, { width: 42 })
        doc.font('Helvetica').fontSize(6.5).fillColor('#334155').text(rk[1], left + 320, curY, { width: 340 })
      }
      curY += 9.5
    }

    // 5. Sign-Off, Disclaimers & End Bar
    const sigY = Math.max(curY + 8, doc.page.height - 134)
    const signers = [
      {
        title: 'Laboratory Analyst',
        name: p.signOff.preparedBy || '—',
        cx: left + 115,
        sig: p.signOff.preparedBySignature,
        stamp: null
      },
      {
        title: 'Quality Manager',
        name: p.signOff.approvedBy || p.signOff.checkedBy || 'Pending approval',
        cx: right - 115,
        sig: p.signOff.approvedBySignature || p.signOff.checkedBySignature,
        stamp: p.signOff.approvedBy ? p.signOff.approvedByStamp || p.signOff.laboratoryStamp : null
      }
    ]
    for (const signer of signers) {
      const blockW = 180
      const bx = signer.cx - blockW / 2
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#0f172a').text(signer.title, bx, sigY, { width: blockW, align: 'center' })
      if (prof.showSignatures) {
        drawDataUrlImage(doc, signer.sig, signer.cx - 46, sigY + 9, 92, 22)
      }
      if (prof.showStamp) {
        drawDataUrlImage(doc, signer.stamp, signer.cx + 46, sigY - 4, 48, 48)
      }
      doc.moveTo(signer.cx - 48, sigY + 32).lineTo(signer.cx + 48, sigY + 32).strokeColor('#334155').lineWidth(0.55).stroke()
      doc.font('Helvetica-Bold').fontSize(7.0).fillColor('#0f172a').text(signer.name, bx, sigY + 36, { width: blockW, align: 'center' })
    }

    const notesY = sigY + 50
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#0f172a').text('NOTES:', left + 18, notesY)
    doc.font('Helvetica').fontSize(6.3).fillColor('#334155').text(prof.disclaimer1, left + 18, notesY + 8, { width: contentW - 36 })
    doc.text(prof.disclaimer2, left + 18, notesY + 16, { width: contentW - 36 })
    if (p.signOff.notes) {
      doc.text(`Revision notes: ${p.signOff.notes}`, left + 18, notesY + 24, { width: contentW - 36 })
    }

    const endY = doc.page.height - 30
    doc.font('Helvetica').fontSize(6.2).fillColor('#64748b').text(`Generated with MyLab · ${prof.name}`, left, endY, {
      width: 260,
      align: 'left'
    })
    doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#0f172a').text('**END OF TEST REPORT**', left, endY - 1, {
      width: contentW,
      align: 'center'
    })
    if (prof.accreditationInfo) {
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#0f172a').text(prof.accreditationInfo, left, endY - 1, {
        width: contentW,
        align: 'right'
      })
    }

    doc.end()
  })
}

export function renderConcreteCubeCertificatePdf(p: IndividualLabReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const left = 60
    const right = 782
    const contentW = right - left // 722 pt

    const cur = p.test.resultsHistory.find((r) => r.isCurrent) ?? p.test.resultsHistory[0]
    const raw = p.test.measurements[0]?.rawInput as CubeCrushingRawInput | undefined
    const res = (cur?.results ?? {}) as Partial<CubeCrushingResult>
    const specimens = res.specimens ?? []

    drawCertificateLetterhead(doc, p.settings, left, right, contentW)

    // Right-aligned underlined certificate number
    const certNo = raw?.certificateNo?.trim() || res.certificateNo?.trim() || p.signOff.reportReference
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#0f172a')
      .text(`CERTIFICATE No: ${certNo}`, left, 100, { width: contentW, align: 'right', underline: true })

    const reqDefault = raw?.targetStrengthMpa ?? res.targetStrengthMpa ?? null
    const hasRequiredStrength =
      reqDefault != null || specimens.some((s) => s.requiredStrengthMpa != null || s.status != null)

    // Metadata block
    const metaRows: [string, string][] = [
      ['PROJECT:', (p.project.name || '—').toUpperCase()],
      ["CLIENT'S NAME:", (p.clientName || '—').toUpperCase()],
      ["CLIENT'S ADDRESS:", (p.clientAddress?.trim() || p.project.location || '—').toUpperCase()],
      ["CLIENT'S CONTACT:", (p.clientContact?.trim() || '—').toUpperCase()],
      [
        'DATE OF SAMPLE RECEPTION:',
        formatCertificateDate(raw?.sampleReceptionDate?.trim() || res.sampleReceptionDate?.trim() || p.sampleReceivedAt || p.test.testDate)
      ],
      ['DATE OF REPORT ISSUE:', formatCertificateDate(raw?.reportIssueDate?.trim() || p.signOff.reportDate)],
      [
        'QUANTITY OF RECEIVED SAMPLE:',
        (raw?.quantityReceived?.trim() || res.quantityReceived?.trim() || `${specimens.length} CUBES`).toUpperCase()
      ],
      ['SAMPLER:', (raw?.sampler?.trim() || res.sampler?.trim() || p.sampleSampledBy || 'CLIENT').toUpperCase()],
      ['TEST METHOD:', `${p.test.standardCode}:${p.test.editionYear}`],
      ...(reqDefault != null ? ([['REQUIRED STRENGTH:', `${reqDefault.toFixed(1)} MPa`]] as [string, string][]) : [])
    ]

    let metaY = 120
    const labelW = 148
    const valW = contentW - labelW
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a')
    for (const [k, v] of metaRows) {
      const h = Math.max(12.5, doc.heightOfString(v, { width: valW }) + 2.5)
      doc.text(k, left, metaY, { width: labelW })
      doc.text(v, left + labelW, metaY, { width: valW })
      metaY += h
    }

    // Centered bold underlined TEST REPORT title
    let curY = metaY + 10
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text('TEST REPORT', left, curY, {
      width: contentW,
      align: 'center',
      underline: true
    })
    curY += 16

    // Table columns summing exactly to contentW (722 pt)
    const cols: { label: string; width: number }[] = hasRequiredStrength
      ? [
          { label: 'CUBE LABEL', width: 72 },
          { label: 'TEST ITEM', width: 116 },
          { label: 'DATE MADE', width: 48 },
          { label: 'DATE TESTED', width: 48 },
          { label: 'AGE\n(Days)', width: 38 },
          { label: 'CUBE SIZE WXDXH\n(mmxmmxmm)', width: 70 },
          { label: 'MASS\n(g)', width: 48 },
          { label: 'DENSITY\n(kg/m3)', width: 48 },
          { label: 'CRUSHING LOAD\n(kN)', width: 60 },
          { label: 'CUBE STRENGTH\n(MPa)', width: 58 },
          { label: 'REQ. STRENGTH\n(MPa)', width: 58 },
          { label: 'REMARKS', width: 58 }
        ]
      : [
          { label: 'CUBE LABEL', width: 84 },
          { label: 'TEST ITEM', width: 138 },
          { label: 'DATE MADE', width: 54 },
          { label: 'DATE TESTED', width: 56 },
          { label: 'AGE OF CUBE\n(Days)', width: 56 },
          { label: 'CUBE SIZE WXDXH\n(mmxmmxmm)', width: 82 },
          { label: 'MASS OF CUBE\n(g)', width: 62 },
          { label: 'DENSITY\n(kg/m3)', width: 58 },
          { label: 'CRUSHING LOAD\n(kN)', width: 66 },
          { label: 'CUBE STRENGTH\n(MPa)', width: 66 }
        ]

    const drawCertTableHeader = (topY: number): number => {
      const headerH = 28
      doc.rect(left, topY, contentW, headerH).strokeColor('#0f172a').lineWidth(0.8).stroke()
      let cx = left
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i]
        if (i > 0) {
          doc.moveTo(cx, topY).lineTo(cx, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
        }
        doc.font('Helvetica-Bold').fontSize(hasRequiredStrength ? 6.4 : 6.8).fillColor('#0f172a')
        const textH = doc.heightOfString(col.label, { width: col.width - 6, align: 'center' })
        const ty = topY + Math.max(3, (headerH - textH) / 2)
        doc.text(col.label, cx + 3, ty, { width: col.width - 6, align: 'center' })
        cx += col.width
      }
      return topY + headerH
    }

    let tableTopY = curY
    curY = drawCertTableHeader(curY)

    for (const sp of specimens) {
      const itemLabel = (sp.testItem?.trim() || '—').toUpperCase()
      doc.font('Helvetica-Bold').fontSize(7.2)
      const itemH = doc.heightOfString(itemLabel, { width: cols[1].width - 8, align: 'center' })
      const rowH = Math.max(32, itemH + 12)

      if (curY + rowH > doc.page.height - 56) {
        doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(1.1).stroke()
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
        curY = 44
        tableTopY = curY
        curY = drawCertTableHeader(curY)
      }

      const effReq = sp.requiredStrengthMpa ?? reqDefault ?? null
      const statusLabel = sp.status ?? (effReq != null ? (sp.compressiveStrengthMpa >= effReq ? 'PASS' : 'FAIL') : null)
      const baseCells = [
        sp.cubeId,
        itemLabel,
        formatCertificateDate(sp.dateMade || raw?.castingDate),
        formatCertificateDate(sp.dateTested || raw?.testingDate),
        sp.ageDays != null ? String(sp.ageDays) : res.ageDays != null ? String(res.ageDays) : '—',
        sp.sizeLabel || '150x150x150',
        sp.massG != null ? String(Math.round(sp.massG)) : '—',
        sp.densityKgM3 != null ? String(Math.round(sp.densityKgM3)) : '—',
        sp.failureLoadKn.toFixed(2),
        sp.compressiveStrengthMpa.toFixed(1)
      ]
      const cells = hasRequiredStrength
        ? [...baseCells, effReq != null ? effReq.toFixed(1) : '—', statusLabel ?? '—']
        : baseCells

      doc.rect(left, curY, contentW, rowH).strokeColor('#0f172a').lineWidth(0.55).stroke()
      let cx = left
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i]
        if (i > 0) {
          doc.moveTo(cx, curY).lineTo(cx, curY + rowH).strokeColor('#0f172a').lineWidth(0.55).stroke()
        }
        const val = cells[i]
        const color =
          hasRequiredStrength && i === cols.length - 1
            ? val === 'PASS'
              ? '#15803d'
              : val === 'FAIL'
                ? '#b91c1c'
                : '#0f172a'
            : '#0f172a'
        doc.font('Helvetica-Bold').fontSize(7.2).fillColor(color)
        const th = doc.heightOfString(val, { width: col.width - 8, align: 'center' })
        const ty = curY + Math.max(4, (rowH - th) / 2)
        doc.text(val, cx + 4, ty, { width: col.width - 8, align: 'center' })
        cx += col.width
      }
      curY += rowH
    }

    // Bold outer table outline
    doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(1.1).stroke()

    drawCertificateSignOffAndFooter(doc, p.settings, left, right, contentW, curY + 6, {
      preparedBy: raw?.preparedBy?.trim() || p.signOff.preparedBy,
      reviewedBy: raw?.reviewedBy?.trim() || p.signOff.checkedBy,
      approvedBy: raw?.approvedBy?.trim() || p.signOff.approvedBy,
      preparedBySignature: p.signOff.preparedBySignature,
      checkedBySignature: p.signOff.checkedBySignature,
      approvedBySignature: p.signOff.approvedBySignature,
      stampDataUrl: p.signOff.approvedByStamp || p.signOff.laboratoryStamp
    })

    doc.end()
  })
}

export function renderFdtCertificatePdf(p: IndividualFieldReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const left = 60
    const right = 782
    const contentW = right - left // 722 pt

    const cur = p.test.resultsHistory.find((r) => r.isCurrent) ?? p.test.resultsHistory[0]
    const raw = p.test.measurements[0]?.rawInput as FdtRawInput | undefined
    const res = (cur?.results ?? {}) as Partial<FdtResult>

    drawCertificateLetterhead(doc, p.settings, left, right, contentW)

    const certNo = raw?.certificateNo?.trim() || res.labRefNo?.trim() || p.signOff.reportReference
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#0f172a')
      .text(`CERTIFICATE No: ${certNo}`, left, 100, { width: contentW, align: 'right', underline: true })

    const metaRows: [string, string][] = [
      ['PROJECT:', (p.project.name || '—').toUpperCase()],
      ["CLIENT'S NAME:", (p.clientName || '—').toUpperCase()],
      ["CLIENT'S ADDRESS:", (p.clientAddress?.trim() || p.project.location || '—').toUpperCase()],
      ["CLIENT'S CONTACT:", (p.clientContact?.trim() || '—').toUpperCase()],
      [
        'SITE LOCATION / POSITION:',
        [p.test.locationName, res.testPosition || raw?.testPosition].filter(Boolean).join(' — ').toUpperCase() || '—'
      ],
      [
        'STRUCTURE (LAYER) / MATERIAL:',
        [res.structureLayer || raw?.structureLayer, res.materialDescription || raw?.materialDescription]
          .filter(Boolean)
          .join(' / ')
          .toUpperCase() || '—'
      ],
      ['DATE TESTED:', formatCertificateDate(p.test.testDate || p.signOff.reportDate)],
      ['DATE OF REPORT ISSUE:', formatCertificateDate(raw?.reportIssueDate?.trim() || p.signOff.reportDate)],
      ['TEST METHOD:', `${p.test.standardCode}:${p.test.editionYear} (SAND REPLACEMENT METHOD)`]
    ]

    let metaY = 118
    const labelW = 156
    const valW = contentW - labelW
    doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#0f172a')
    for (const [k, v] of metaRows) {
      const h = Math.max(12, doc.heightOfString(v, { width: valW }) + 2)
      doc.text(k, left, metaY, { width: labelW })
      doc.text(v, left + labelW, metaY, { width: valW })
      metaY += h
    }

    let curY = metaY + 8
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text('FIELD DENSITY TEST (FDT) CERTIFICATE', left, curY, {
      width: contentW,
      align: 'center',
      underline: true
    })
    curY += 15

    // 12-column bordered table summing exactly to 722 pt
    const cols: { label: string; width: number }[] = [
      { label: 'TEST POINT', width: 84 },
      { label: 'TRAY', width: 48 },
      { label: 'DEPTH\n(mm)', width: 44 },
      { label: 'SAND IN HOLE\nE (g)', width: 58 },
      { label: 'SAND DENSITY\nF (Mg/m3)', width: 58 },
      { label: 'HOLE VOL\nG (cm3)', width: 58 },
      { label: 'WET SOIL\nM (g)', width: 56 },
      { label: 'WET DENS.\n(Mg/m3)', width: 60 },
      { label: 'AVG MC\n(%)', width: 52 },
      { label: 'DRY DENS.\n(Mg/m3)', width: 62 },
      { label: 'MDD\n(Mg/m3)', width: 58 },
      { label: 'REL. COMP.\n(%)', width: 84 }
    ]

    const drawFdtTableHeader = (topY: number): number => {
      const headerH = 26
      doc.rect(left, topY, contentW, headerH).strokeColor('#0f172a').lineWidth(0.8).stroke()
      let cx = left
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i]
        if (i > 0) doc.moveTo(cx, topY).lineTo(cx, topY + headerH).strokeColor('#0f172a').lineWidth(0.55).stroke()
        doc.font('Helvetica-Bold').fontSize(6.4).fillColor('#0f172a')
        const textH = doc.heightOfString(col.label, { width: col.width - 4, align: 'center' })
        doc.text(col.label, cx + 2, topY + Math.max(3, (headerH - textH) / 2), { width: col.width - 4, align: 'center' })
        cx += col.width
      }
      return topY + headerH
    }

    const ptRows: string[][] =
      res.points && res.points.length > 0
        ? res.points.map((pt) => [
            pt.pointId,
            pt.trayNumber?.trim() || '—',
            pt.testDepthMm != null ? pt.testDepthMm.toFixed(1) : '—',
            pt.sandInHoleMassG != null ? pt.sandInHoleMassG.toFixed(1) : '—',
            pt.sandBulkDensityMgM3 ? pt.sandBulkDensityMgM3.toFixed(4) : '—',
            pt.holeVolumeCm3 != null ? pt.holeVolumeCm3.toFixed(1) : '—',
            pt.wetExcavatedSoilMassG.toFixed(1),
            pt.wetDensityMgM3 != null ? pt.wetDensityMgM3.toFixed(3) : '—',
            pt.averageMoisturePct != null ? pt.averageMoisturePct.toFixed(2) : '—',
            pt.dryDensityMgM3 != null ? pt.dryDensityMgM3.toFixed(3) : '—',
            pt.mddMgM3 != null ? pt.mddMgM3.toFixed(4) : '—',
            pt.compactionPct != null ? `${pt.compactionPct.toFixed(2)}%` : '—'
          ])
        : [
            [
              p.test.testReference,
              '—',
              '—',
              res.sandInHoleMassG != null ? res.sandInHoleMassG.toFixed(1) : '—',
              raw?.sandBulkDensityMgM3 ? raw.sandBulkDensityMgM3.toFixed(4) : '—',
              res.holeVolumeCm3 != null ? res.holeVolumeCm3.toFixed(1) : '—',
              raw?.wetExcavatedSoilMassG != null ? raw.wetExcavatedSoilMassG.toFixed(1) : '—',
              res.wetDensityMgM3 != null ? res.wetDensityMgM3.toFixed(3) : '—',
              res.moistureContentPct != null ? res.moistureContentPct.toFixed(2) : '—',
              res.dryDensityMgM3 != null ? res.dryDensityMgM3.toFixed(3) : '—',
              res.mddMgM3 != null ? res.mddMgM3.toFixed(4) : '—',
              res.compactionPct != null ? `${res.compactionPct.toFixed(2)}%` : '—'
            ]
          ]

    let tableTopY = curY
    curY = drawFdtTableHeader(curY)
    for (const cells of ptRows) {
      doc.font('Helvetica-Bold').fontSize(7)
      const ptH = doc.heightOfString(cells[0], { width: cols[0].width - 6, align: 'center' })
      const rowH = Math.max(22, ptH + 10)
      if (curY + rowH > doc.page.height - 64) {
        doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(1.1).stroke()
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
        curY = 44
        tableTopY = curY
        curY = drawFdtTableHeader(curY)
      }
      doc.rect(left, curY, contentW, rowH).strokeColor('#0f172a').lineWidth(0.55).stroke()
      let cx = left
      for (let i = 0; i < cols.length; i++) {
        const col = cols[i]
        if (i > 0) doc.moveTo(cx, curY).lineTo(cx, curY + rowH).strokeColor('#0f172a').lineWidth(0.55).stroke()
        const val = cells[i]
        doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f172a')
        const th = doc.heightOfString(val, { width: col.width - 6, align: 'center' })
        doc.text(val, cx + 3, curY + Math.max(3, (rowH - th) / 2), { width: col.width - 6, align: 'center' })
        cx += col.width
      }
      curY += rowH
    }
    doc.rect(left, tableTopY, contentW, curY - tableTopY).strokeColor('#0f172a').lineWidth(1.1).stroke()

    // Statistical acceptance strip (8 columns summing to 722 pt)
    if (res.statistics) {
      const st = res.statistics
      curY += 10
      if (curY + 42 > doc.page.height - 64) {
        doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 })
        curY = 48
      }
      const statCols: { label: string; val: string; width: number; color?: string }[] = [
        { label: 'MEAN (%)', val: st.meanCompactionPct != null ? `${st.meanCompactionPct.toFixed(2)}%` : '—', width: 88 },
        { label: 'STD DEV', val: st.stdDevPct != null ? st.stdDevPct.toFixed(2) : '—', width: 80 },
        { label: 'N', val: String(st.count), width: 54 },
        { label: "STUDENT'S t", val: st.studentT != null ? st.studentT.toFixed(2) : '—', width: 84 },
        { label: 'K (t/√N)', val: st.kFactor.toFixed(4), width: 92 },
        { label: 'MIN SPEC (%)', val: st.minSpecPct != null ? `${st.minSpecPct.toFixed(1)}%` : '—', width: 96 },
        {
          label: 'PASSING CRITERIA (%)',
          val: st.passingCriteriaPct != null ? `${st.passingCriteriaPct.toFixed(2)}%` : '—',
          width: 120
        },
        {
          label: 'REMARKS',
          val: st.status ?? '—',
          width: 108,
          color: st.status === 'PASSED' ? '#15803d' : st.status === 'FAILED' ? '#b91c1c' : '#0f172a'
        }
      ]
      const sh1 = 16
      const sh2 = 18
      doc.rect(left, curY, contentW, sh1 + sh2).strokeColor('#0f172a').lineWidth(0.9).stroke()
      doc.moveTo(left, curY + sh1).lineTo(right, curY + sh1).strokeColor('#0f172a').lineWidth(0.55).stroke()
      let sx = left
      for (let i = 0; i < statCols.length; i++) {
        const sc = statCols[i]
        if (i > 0) doc.moveTo(sx, curY).lineTo(sx, curY + sh1 + sh2).strokeColor('#0f172a').lineWidth(0.55).stroke()
        doc.font('Helvetica-Bold').fontSize(6.4).fillColor('#0f172a').text(sc.label, sx + 2, curY + 5, {
          width: sc.width - 4,
          align: 'center'
        })
        doc.font('Helvetica-Bold').fontSize(7.2).fillColor(sc.color ?? '#0f172a').text(sc.val, sx + 2, curY + sh1 + 5, {
          width: sc.width - 4,
          align: 'center'
        })
        sx += sc.width
      }
      curY += sh1 + sh2
    }

    const rem = res.remark?.trim() || raw?.remark?.trim()
    if (rem) {
      curY += 8
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#0f172a').text(`REMARK: ${rem}`, left, curY, { width: contentW })
      curY += Math.max(12, doc.heightOfString(`REMARK: ${rem}`, { width: contentW }))
    }

    drawCertificateSignOffAndFooter(doc, p.settings, left, right, contentW, curY, {
      preparedBy: raw?.preparedBy?.trim() || p.signOff.preparedBy,
      reviewedBy: raw?.reviewedBy?.trim() || p.signOff.checkedBy,
      approvedBy: raw?.approvedBy?.trim() || p.signOff.approvedBy,
      preparedBySignature: p.signOff.preparedBySignature,
      checkedBySignature: p.signOff.checkedBySignature,
      approvedBySignature: p.signOff.approvedBySignature,
      stampDataUrl: p.signOff.approvedByStamp || p.signOff.laboratoryStamp
    })

    doc.end()
  })
}

export function renderIndividualLabPdf(p: IndividualLabReportPayload): Promise<Buffer> {
  if (p.test.testTypeCode === 'CUBE_CRUSHING') {
    return renderConcreteCubeCertificatePdf(p)
  }
  if (LAB_TEST_SUBCATEGORIES[p.test.testTypeCode] === 'SOIL') {
    const sampleStub: SampleRecord = p.sampleRecord ?? {
      id: p.test.sampleId,
      projectId: p.project.id,
      projectReference: p.project.reference,
      projectName: p.project.name,
      reference: p.sampleReference,
      locationId: p.test.locationId ?? null,
      locationName: p.test.locationName ?? null,
      boreholeId: null,
      boreholeReference: p.test.boreholeReference ?? null,
      sampleType: 'BULK',
      depthFromM: p.test.depthFromM ?? null,
      depthToM: p.test.depthToM ?? null,
      dateSampled: p.sampleReceivedAt ?? null,
      sampledById: null,
      sampledByName: p.sampleSampledBy ?? null,
      receivedAt: p.sampleReceivedAt ?? null,
      description: p.test.sampleDescription ?? '',
      storageLocation: '',
      status: 'TESTED',
      createdAt: p.test.updatedAt
    }
    const data = buildSoilSummaryData([p.test], [sampleStub], { approvedOnly: false })
    return renderSoilSummaryPdf({
      settings: p.settings,
      project: p.project,
      clientName: p.clientName,
      clientAddress: p.clientAddress,
      clientContact: p.clientContact,
      certificateNo: p.certificateNo,
      testMethod: p.testMethod || `${p.test.standardCode}:${p.test.editionYear}`,
      quantityReceived: p.quantityReceived,
      sampler: p.sampler || p.sampleSampledBy || undefined,
      sampleReceptionDate: p.sampleReceptionDate || p.sampleReceivedAt,
      data,
      signOff: p.signOff
    })
  }
  return renderToBuffer((doc) => {
    drawHeader(doc, p.settings, `${p.test.testTypeName} Report`, p.signOff)
    sectionTitle(doc, 'Project & Test Identification')
    drawKeyValueGrid(doc, [
      ['Project', `${p.project.reference} — ${p.project.name}`],
      ['Client', p.clientName],
      ['Project location', p.project.location],
      ['Sample reference', p.sampleReference],
      ['Test reference', p.test.testReference],
      ['Test date', p.test.testDate ?? '—'],
      ['Standard & edition', `${p.test.standardCode}:${p.test.editionYear}`],
      ['Method / Status', `${p.test.testMethod} (${p.test.status})`]
    ])
    renderLabBody(doc, p.test)
    drawSignOffBlock(doc, p.signOff, p.settings)
    stampFooters(doc, p.signOff, p.settings)
  })
}

export function renderIndividualFieldPdf(p: IndividualFieldReportPayload): Promise<Buffer> {
  if (p.test.testTypeCode === 'FDT') {
    return renderFdtCertificatePdf(p)
  }
  return renderToBuffer((doc) => {
    drawHeader(doc, p.settings, `${p.test.testTypeName} Report`, p.signOff)
    sectionTitle(doc, 'Project & Investigation Identification')
    drawKeyValueGrid(doc, [
      ['Project', `${p.project.reference} — ${p.project.name}`],
      ['Client', p.clientName],
      ['Site location', p.test.locationName],
      ['Borehole', p.test.boreholeReference ?? '—'],
      ['Investigation ref.', p.test.testReference],
      ['Test date', p.test.testDate ?? '—'],
      ['Standard & edition', `${p.test.standardCode}:${p.test.editionYear}`],
      ['Method / Status', `${p.test.testMethod} (${p.test.status})`]
    ])
    renderFieldBody(doc, p.test)
    drawSignOffBlock(doc, p.signOff, p.settings)
    stampFooters(doc, p.signOff, p.settings)
  })
}

export function renderConsolidatedProjectPdf(p: ConsolidatedReportPayload): Promise<Buffer> {
  const data = buildSoilSummaryData(p.labTests, p.samples, { approvedOnly: p.approvedOnly ?? false })
  const soilSampleIds = new Set(data.samples.map((s) => s.sampleId))
  const extraLabTests = p.labTests.filter(
    (t) =>
      LAB_TEST_SUBCATEGORIES[t.testTypeCode] !== 'SOIL' &&
      !(t.testTypeCode === 'CA_BULK_DENSITY_VOIDS' && soilSampleIds.has(t.sampleId))
  )

  return renderSoilSummaryPdf({
    settings: p.settings,
    project: p.project,
    clientName: p.clientName,
    clientAddress: p.clientAddress,
    clientContact: p.clientContact,
    certificateNo: p.certificateNo,
    testMethod: p.testMethod,
    quantityReceived: p.quantityReceived,
    sampler: p.sampler,
    sampleReceptionDate: p.sampleReceptionDate,
    data,
    extraLabTests,
    extraFieldTests: p.fieldTests,
    approvedOnly: p.approvedOnly,
    signOff: p.signOff
  })
}
