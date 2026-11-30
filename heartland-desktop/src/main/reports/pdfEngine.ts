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
}

export interface IndividualLabReportPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  sampleReference: string
  test: LabTestDetail
  signOff: ReportSignOff
}

export interface IndividualFieldReportPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  test: FieldTestDetail
  signOff: ReportSignOff
}

export interface ConsolidatedReportPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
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

function drawHeader(doc: Doc, settings: AppSettings, title: string, signOff: ReportSignOff): void {
  const w = doc.page.width
  doc.rect(0, 0, w, 64).fill('#0b1b33')
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#ffffff').text(settings.laboratoryName || 'Heartland Laboratory', 42, 16)
  doc.font('Helvetica').fontSize(8.5).fillColor('#cbd5e1').text(settings.laboratoryAddress || 'Civil Engineering & Geotechnical Testing Laboratory', 42, 36)
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff').text(signOff.reportReference, w - 180, 18, { width: 138, align: 'right' })
  doc.font('Helvetica').fontSize(8.5).fillColor('#cbd5e1').text(`Rev ${signOff.revisionNo} · ${signOff.statusLabel}`, w - 180, 34, { width: 138, align: 'right' })
  doc.y = 78
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0f172a').text(title, 42)
  doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text(`Report date: ${signOff.reportDate}`, 42)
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

function drawTable(doc: Doc, headers: string[], rows: string[][], colWidths?: number[]): void {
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

function drawSignOffBlock(doc: Doc, signOff: ReportSignOff): void {
  ensureSpace(doc, 85)
  doc.moveDown(0.6)
  if (signOff.notes) {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155').text('Report notes:', 42)
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(signOff.notes, 42, doc.y, { width: doc.page.width - 84 })
    doc.moveDown(0.5)
  }
  const y = doc.y
  const w = (doc.page.width - 84) / 3
  const cols: [string, string][] = [
    ['Prepared by', signOff.preparedBy],
    ['Checked / Reviewed by', signOff.checkedBy || 'Pending review'],
    ['Approved by', signOff.approvedBy || 'Pending approval']
  ]
  cols.forEach(([label, val], idx) => {
    const x = 42 + idx * w
    doc.rect(x, y, w - 6, 42).strokeColor('#cbd5e1').lineWidth(0.7).stroke()
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748b').text(label.toUpperCase(), x + 6, y + 6)
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(val, x + 6, y + 20, { width: w - 18 })
  })
  doc.y = y + 50
}

function stampFooters(doc: Doc, signOff: ReportSignOff): void {
  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    const y = doc.page.height - 34
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(
      `Heartland Desktop · ${signOff.reportReference} (Rev ${signOff.revisionNo}) · Page ${i + 1} of ${range.count}`,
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
      drawKeyValueGrid(doc, [
        ['Certificate / Grade', `${r.certificateNo || '—'} / ${r.concreteGrade}`],
        ['Sample reception / Sampler', `${r.sampleReceptionDate || '—'} / ${r.sampler || '—'}`],
        ['Quantity received / Age', `${r.quantityReceived || `${r.specimens.length} CUBES`} / ${r.ageDays != null ? `${r.ageDays} days` : '—'}`],
        [
          'Average density / strength',
          `${r.averageDensityKgM3 != null ? `${r.averageDensityKgM3} kg/m³` : '—'} / ${r.averageStrengthMpa != null ? `${r.averageStrengthMpa.toFixed(1)} MPa` : '—'}`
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
          'Size WxDxH (mm)',
          'Mass (g)',
          'Density (kg/m³)',
          'Crushing Load (kN)',
          'Cube Strength (MPa)'
        ],
        r.specimens.map((s) => [
          s.cubeId,
          s.testItem || '—',
          s.dateMade || cIn?.castingDate || '—',
          s.dateTested || cIn?.testingDate || '—',
          s.ageDays != null ? String(s.ageDays) : r.ageDays != null ? String(r.ageDays) : '—',
          s.sizeLabel || '150x150x150',
          s.massG != null ? String(s.massG) : '—',
          s.densityKgM3 != null ? String(s.densityKgM3) : '—',
          s.failureLoadKn.toFixed(2),
          s.compressiveStrengthMpa.toFixed(1)
        ])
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
        ensureSpace(doc, 180)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 165,
          title: 'Moisture-Density Compaction Curve',
          xLabel: 'Moisture Content (%)',
          yLabel: 'Dry Density (Mg/m³)',
          series: [{ name: 'Dry density', color: '#245cb8', points: r.fittedCurve.map((c) => ({ x: c.moisturePct, y: c.fittedDryDensityMgM3 })) }]
        })
        doc.y += 174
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
      drawKeyValueGrid(doc, [
        ['Depth span', `${r.initialDepthMm} – ${r.finalDepthMm} mm`],
        ['Total blows / Penetration', `${r.totalBlows} blows / ${r.totalPenetrationMm} mm`],
        ['Average DPI', r.averageDpiMmPerBlow != null ? `${r.averageDpiMmPerBlow} mm/blow` : '—'],
        ['Profile notes', dIn?.soilProfileNotes || '—']
      ])
      drawTable(
        doc,
        r.includeEmpiricalCbrEstimate
          ? ['Depth (mm)', 'Δ Blows', 'Δ Pen (mm)', 'DPI (mm/blow)', 'Emp. CBR (%)']
          : ['Depth (mm)', 'Δ Blows', 'Δ Pen (mm)', 'DPI (mm/blow)'],
        r.intervals.map((iv) =>
          r.includeEmpiricalCbrEstimate
            ? [`${iv.fromDepthMm}–${iv.toDepthMm}`, String(iv.deltaBlows), String(iv.deltaPenetrationMm), iv.dpiMmPerBlow.toFixed(2), iv.empiricalCbrEstimatePct != null ? String(iv.empiricalCbrEstimatePct) : '—']
            : [`${iv.fromDepthMm}–${iv.toDepthMm}`, String(iv.deltaBlows), String(iv.deltaPenetrationMm), iv.dpiMmPerBlow.toFixed(2)]
        )
      )
      if (r.penetrationCurve.length >= 2) {
        ensureSpace(doc, 180)
        drawLineChart(doc, {
          x: 42,
          y: doc.y,
          width: doc.page.width - 84,
          height: 165,
          title: 'DCP Penetration Depth vs Cumulative Blows',
          xLabel: 'Cumulative Blows',
          yLabel: 'Depth (mm)',
          reverseY: true,
          series: [{ name: 'Depth', color: '#245cb8', points: r.penetrationCurve.map((c) => ({ x: c.cumulativeBlows, y: c.depthMm })) }]
        })
        doc.y += 174
      }
      if (r.bearingCapacity && r.bearingCapacity.length > 0) {
        ensureSpace(doc, 90)
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#1e293b').text('Evaluation of Bearing Capacities Using DCP Data (HLE/TF/S/1-1)', 42)
        doc.moveDown(0.3)
        drawTable(
          doc,
          ['Depth (m)', 'DN (mm/blow)', 'Approx. N', 'qu (kPa)', 'Cu (kPa)', 'Ult. BC (kPa)', 'Allow. BC (kPa)'],
          r.bearingCapacity.map((b) => [
            b.depthM.toFixed(2),
            b.penetrationIndexMmPerBlow.toFixed(2),
            b.approxNValue.toFixed(2),
            b.ucsQuKpa.toFixed(1),
            b.undrainedCohesionCuKpa.toFixed(1),
            b.ultimateBearingKpa.toFixed(1),
            b.allowableBearingKpa.toFixed(1)
          ])
        )
      }
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text(r.correlationNote, 42)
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
          ['Point', 'Sand Hole (g)', 'Vol (cm³)', 'Wet Soil (g)', 'Wet Dens.', 'Avg MC (%)', 'Dry Dens.', 'MDD', 'RC (%)'],
          r.points.map((pt) => [
            pt.pointId,
            pt.sandInHoleMassG != null ? pt.sandInHoleMassG.toFixed(1) : '—',
            pt.holeVolumeCm3 != null ? pt.holeVolumeCm3.toFixed(1) : '—',
            pt.wetExcavatedSoilMassG.toFixed(0),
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

export function renderIndividualLabPdf(p: IndividualLabReportPayload): Promise<Buffer> {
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
    drawSignOffBlock(doc, p.signOff)
    stampFooters(doc, p.signOff)
  })
}

export function renderIndividualFieldPdf(p: IndividualFieldReportPayload): Promise<Buffer> {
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
    drawSignOffBlock(doc, p.signOff)
    stampFooters(doc, p.signOff)
  })
}

export function renderConsolidatedProjectPdf(p: ConsolidatedReportPayload): Promise<Buffer> {
  return renderToBuffer((doc) => {
    drawHeader(doc, p.settings, `Consolidated Project Report — ${p.project.reference}`, p.signOff)
    sectionTitle(doc, 'Project Overview')
    drawKeyValueGrid(doc, [
      ['Project name', p.project.name],
      ['Project reference', p.project.reference],
      ['Client', p.clientName],
      ['Project type', p.project.projectType],
      ['Location', p.project.location],
      ['Status', p.project.status],
      ['Start / Completion', `${p.project.startDate ?? '—'} → ${p.project.completionDate ?? '—'}`],
      ['Consulting engineer', p.project.consultingEngineerName ?? '—'],
      ['Data Basis', p.approvedOnly ? 'Approved Project Data Only' : 'All Calculated Project Data']
    ])

    if (
      p.project.scopeOfWork ||
      p.project.clientRequirements ||
      (p.project.applicableStandards && p.project.applicableStandards.length > 0) ||
      p.project.projectSpecifications
    ) {
      sectionTitle(doc, 'Scope of Investigation, Standards & Specifications')
      drawKeyValueGrid(doc, [
        ['Scope of Work', p.project.scopeOfWork || '—'],
        ['Client Requirements', p.project.clientRequirements || '—'],
        ['Applicable Standards', p.project.applicableStandards?.length ? p.project.applicableStandards.join(', ') : '—'],
        ['Project Specifications', p.project.projectSpecifications || '—']
      ])
    }

    sectionTitle(doc, 'Site Locations & Boreholes')
    if (p.locations.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text('No site locations registered.', 42)
    } else {
      drawTable(
        doc,
        ['Location', 'Elevation (m)', 'Boreholes', 'Samples', 'Description'],
        p.locations.map((l) => [l.name, l.elevationM != null ? l.elevationM.toFixed(2) : '—', String(l.boreholeCount), String(l.sampleCount), l.description || '—'])
      )
    }
    if (p.boreholes.length > 0) {
      drawTable(
        doc,
        ['Borehole', 'Location', 'Depth (m)', 'Groundwater (m)', 'Method'],
        p.boreholes.map((b) => [b.reference, b.locationName, b.depthM.toFixed(2), b.groundwaterDepthM != null ? b.groundwaterDepthM.toFixed(2) : '—', b.drillingMethod || '—'])
      )
    }

    sectionTitle(doc, 'Sample Register')
    if (p.samples.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text('No samples registered.', 42)
    } else {
      drawTable(
        doc,
        ['Sample Ref', 'Type', 'Location / Borehole', 'Origin Field Test', 'Depth (m)', 'Status'],
        p.samples.map((s) => [
          s.reference,
          s.sampleType,
          s.boreholeReference ?? s.locationName ?? '—',
          s.originFieldTestRef ?? '—',
          s.depthFromM != null && s.depthToM != null ? `${s.depthFromM}–${s.depthToM}` : '—',
          s.status
        ])
      )
    }

    sectionTitle(doc, 'Combined USCS Soil Classifications (ASTM D2487)')
    if (p.analysis.uscsClassifications.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text('No combined USCS classifications available.', 42)
    } else {
      drawTable(
        doc,
        ['Sample', 'Sieve / Atterberg', '% < 0.075mm', 'LL / PI', 'USCS Symbol', 'Group Name'],
        p.analysis.uscsClassifications.map((u) => [
          u.sampleReference,
          `${u.sieveTestRef ?? '—'} / ${u.atterbergTestRef ?? '—'}`,
          u.pctPassing075 != null ? `${u.pctPassing075.toFixed(1)}%` : '—',
          u.nonPlastic ? 'NP' : u.liquidLimitPct != null ? `${u.liquidLimitPct}/${u.plasticityIndexPct}` : '—',
          u.symbol ?? 'INCOMPLETE',
          u.groupName
        ])
      )
    }

    sectionTitle(doc, 'Specification Compliance Checks')
    if (p.analysis.specEvaluations.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text('No specification evaluations recorded.', 42)
    } else {
      drawTable(
        doc,
        ['Specification', 'Test Ref', 'Parameter', 'Range', 'Actual', 'Result'],
        p.analysis.specEvaluations.map((e) => [
          e.specName,
          e.testReference,
          e.parameterKey,
          `${e.minValue ?? '−∞'} to ${e.maxValue ?? '+∞'} ${e.units}`,
          e.actualValue != null ? `${e.actualValue} ${e.units}` : '—',
          e.status
        ])
      )
    }

    if (p.analysis.interpretations.length > 0) {
      sectionTitle(doc, 'Engineering Interpretations')
      for (const interp of p.analysis.interpretations) {
        ensureSpace(doc, 32)
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(`${interp.interpretedByName ?? 'Engineer'} (${interp.interpretedAt.slice(0, 10)}):`, 42)
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(interp.summary, 42, doc.y, { width: doc.page.width - 84 })
        if (interp.recommendation) {
          doc.font('Helvetica-Oblique').fontSize(8).fillColor('#475569').text(`Recommendation: ${interp.recommendation}`, 42, doc.y, { width: doc.page.width - 84 })
        }
        doc.moveDown(0.3)
      }
    }

    for (const lt of p.labTests) {
      doc.addPage()
      drawHeader(doc, p.settings, `Appendix — ${lt.testReference} (${lt.testTypeName})`, p.signOff)
      drawKeyValueGrid(doc, [
        ['Sample', lt.sampleReference],
        ['Standard', `${lt.standardCode}:${lt.editionYear}`],
        ['Status', lt.status],
        ['Test date', lt.testDate ?? '—']
      ])
      renderLabBody(doc, lt)
    }

    for (const ft of p.fieldTests) {
      doc.addPage()
      drawHeader(doc, p.settings, `Appendix — ${ft.testReference} (${ft.testTypeName})`, p.signOff)
      drawKeyValueGrid(doc, [
        ['Location / Borehole', `${ft.locationName}${ft.boreholeReference ? ` / ${ft.boreholeReference}` : ''}`],
        ['Standard', `${ft.standardCode}:${ft.editionYear}`],
        ['Status', ft.status],
        ['Test date', ft.testDate ?? '—']
      ])
      renderFieldBody(doc, ft)
    }

    if (p.qaApprovals && p.qaApprovals.length > 0) {
      sectionTitle(doc, 'Quality Assurance & Approval Records')
      drawTable(
        doc,
        ['Category', 'Test ID', 'Action', 'Resulting Status', 'Acted By', 'Date / Comments'],
        p.qaApprovals.slice(0, 25).map((a) => [
          a.testCategory,
          String(a.testId),
          a.action,
          a.toStatus,
          a.actedByName,
          `${a.actedAt.slice(0, 10)}${a.comments ? ` — ${a.comments}` : ''}`
        ])
      )
    }

    if (p.attachments && p.attachments.length > 0) {
      sectionTitle(doc, 'Appendices & Project Attachments')
      drawTable(
        doc,
        ['File Name', 'Target', 'Description', 'Uploaded By', 'SHA-256 (prefix)'],
        p.attachments.map((att) => [
          att.fileName,
          att.entityLabel,
          att.description || '—',
          att.uploadedByName ?? '—',
          att.sha256.slice(0, 12)
        ])
      )
    }

    drawSignOffBlock(doc, p.signOff)
    stampFooters(doc, p.signOff)
  })
}
