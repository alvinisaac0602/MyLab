import PDFDocument from 'pdfkit'
import type { EngineeringAnalysisReportPayload, MaterialCategorySummary, SoilGeotechAnalysisData } from '@shared/engineeringAnalysis'
import type { AppSettings, ProjectDetail } from '@shared/types'
import { drawLineChart, type ChartSeries } from './charts'
import { drawDataUrlImage, type ReportSignOff } from './pdfEngine'

type Doc = InstanceType<typeof PDFDocument>

export interface EngineeringAnalysisPdfPayload {
  settings: AppSettings
  project: ProjectDetail
  clientName: string
  clientAddress?: string
  clientContact?: string
  data: EngineeringAnalysisReportPayload
  signOff: ReportSignOff
}

const CHART_PALETTE = ['#1d4ed8', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0891b2']

function resolveLabBranding(settings: AppSettings) {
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
  const reportHeader = (p?.reportHeader || name).trim()
  const reportFooter = (p?.reportFooter || name).trim()
  const showSignatures = p?.showSignatures ?? true
  const showStamp = p?.showStamp ?? true
  const disclaimer1 =
    (p?.reportDisclaimer1 ?? '').trim() ||
    `1. Results and analytical summaries herein apply solely to the tested materials and investigation points submitted to ${name}${physicalLocation ? ` (${physicalLocation})` : ''}.`
  const disclaimer2 =
    (p?.reportDisclaimer2 ?? '').trim() ||
    `2. This technical assessment report shall not be reproduced except in full without written authorisation from ${name}.`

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
    disclaimer1,
    disclaimer2
  }
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return Number(v.toFixed(digits)).toString()
}

function ensureSpace(doc: Doc, needed: number): void {
  if (doc.y + needed > doc.page.height - 64) {
    doc.addPage()
  }
}

function drawBannerHeader(doc: Doc, settings: AppSettings, signOff: ReportSignOff, subtitle: string): void {
  const w = doc.page.width
  const prof = resolveLabBranding(settings)
  doc.rect(0, 0, w, 68).fill('#0b1b33')

  let textX = 42
  if (prof.logoDataUrl) {
    doc.roundedRect(42, 12, 44, 44, 4).fill('#ffffff')
    drawDataUrlImage(doc, prof.logoDataUrl, 44, 14, 40, 40)
    textX = 96
  }

  const contacts = [prof.address, prof.country, prof.telephone, prof.email, prof.website].filter(Boolean).join(' · ')
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor('#ffffff')
    .text(prof.reportHeader || prof.name, textX, 14, { width: w - textX - 188, ellipsis: true })
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#cbd5e1')
    .text(contacts || prof.tagline || 'Construction Materials & Geotechnical Testing', textX, 34, {
      width: w - textX - 188,
      ellipsis: true
    })
  const regLine = [prof.registrationNumber ? `Reg: ${prof.registrationNumber}` : '', prof.accreditationInfo || '']
    .filter(Boolean)
    .join(' · ')
  if (regLine) {
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#94a3b8')
      .text(regLine, textX, 47, { width: w - textX - 188, ellipsis: true })
  }

  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#ffffff')
    .text(signOff.reportReference, w - 182, 16, { width: 140, align: 'right' })
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#cbd5e1')
    .text(`Rev ${signOff.revisionNo} · ${signOff.statusLabel}`, w - 182, 32, { width: 140, align: 'right' })
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#94a3b8')
    .text(signOff.reportDate, w - 182, 46, { width: 140, align: 'right' })

  doc.y = 82
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0f172a').text('ENGINEERING ANALYSIS & TECHNICAL ASSESSMENT REPORT', 42)
  doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(subtitle, 42)
  doc.moveDown(0.35)
  doc.moveTo(42, doc.y).lineTo(w - 42, doc.y).strokeColor('#cbd5e1').lineWidth(0.8).stroke()
  doc.moveDown(0.55)
}

function drawSectionHeading(doc: Doc, text: string, subnote?: string): void {
  ensureSpace(doc, 38)
  doc.moveDown(0.35)
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#1e3a8a').text(text.toUpperCase(), 42)
  if (subnote) {
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(subnote, 42, doc.y, { width: doc.page.width - 84 })
  }
  doc.moveDown(0.25)
}

function drawCalloutBox(
  doc: Doc,
  title: string,
  body: string,
  colors: { bg: string; border: string; title: string; text: string }
): void {
  const width = doc.page.width - 84
  doc.font('Helvetica').fontSize(8)
  const textHeight = doc.heightOfString(body, { width: width - 16 })
  const boxHeight = Math.max(36, textHeight + 24)
  ensureSpace(doc, boxHeight + 8)
  const y = doc.y
  doc.roundedRect(42, y, width, boxHeight, 4).fillAndStroke(colors.bg, colors.border)
  doc.font('Helvetica-Bold').fontSize(8).fillColor(colors.title).text(title, 50, y + 6, { width: width - 16 })
  doc.font('Helvetica').fontSize(8).fillColor(colors.text).text(body, 50, y + 18, { width: width - 16 })
  doc.y = y + boxHeight + 6
}

function drawKvPairs(doc: Doc, pairs: [string, string][]): void {
  const left = 42
  const colW = (doc.page.width - 84) / 2
  for (let i = 0; i < pairs.length; i += 2) {
    ensureSpace(doc, 18)
    const y = doc.y
    for (let c = 0; c < 2 && i + c < pairs.length; c++) {
      const [k, v] = pairs[i + c]
      const x = left + c * colW
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748b').text(`${k}:`, x, y, { width: 108 })
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(v || '—', x + 108, y, { width: colW - 114, ellipsis: true })
    }
    doc.y = y + 15
  }
  doc.moveDown(0.3)
}

function drawCompactTable(
  doc: Doc,
  headers: string[],
  rows: string[][],
  widths: number[],
  statusColIdx?: number
): void {
  if (rows.length === 0) return
  const totalW = widths.reduce((a, b) => a + b, 0)

  const renderHead = () => {
    ensureSpace(doc, 28)
    const y = doc.y
    doc.rect(42, y, totalW, 18).fill('#0f172a')
    let x = 42
    headers.forEach((h, i) => {
      doc
        .font('Helvetica-Bold')
        .fontSize(7)
        .fillColor('#ffffff')
        .text(h, x + 3, y + 5, { width: widths[i] - 6, lineBreak: false, ellipsis: true })
      x += widths[i]
    })
    doc.y = y + 18
  }

  renderHead()
  rows.forEach((row, rIdx) => {
    if (doc.y + 18 > doc.page.height - 62) {
      doc.addPage()
      renderHead()
    }
    const y = doc.y
    if (rIdx % 2 === 1) {
      doc.rect(42, y, totalW, 16).fill('#f8fafc')
    }
    let x = 42
    row.forEach((cell, cIdx) => {
      const text = cell ?? '—'
      let color = '#0f172a'
      let font: 'Helvetica' | 'Helvetica-Bold' = 'Helvetica'
      if (statusColIdx != null && cIdx === statusColIdx) {
        font = 'Helvetica-Bold'
        if (text.includes('FAIL') || text.includes('ATTENTION') || text.includes('LOW') || text.includes('high')) {
          color = '#b91c1c'
        } else if (text.includes('PASS') || text.includes('SATISFACTORY') || text.includes('APPROVED')) {
          color = '#15803d'
        } else if (text.includes('WARN') || text.includes('REVIEW') || text.includes('MEDIUM')) {
          color = '#b45309'
        } else {
          color = '#475569'
        }
      }
      doc
        .font(font)
        .fontSize(7.2)
        .fillColor(color)
        .text(text, x + 3, y + 4, { width: widths[cIdx] - 6, lineBreak: false, ellipsis: true })
      x += widths[cIdx]
    })
    doc.moveTo(42, y + 16).lineTo(42 + totalW, y + 16).strokeColor('#e2e8f0').lineWidth(0.45).stroke()
    doc.y = y + 16
  })
  doc.moveDown(0.4)
}

function drawNarrativeBlock(doc: Doc, label: string, content: string): void {
  const clean = content.trim()
  if (!clean) return
  const width = doc.page.width - 84
  doc.font('Helvetica').fontSize(8.2)
  const needed = Math.min(220, doc.heightOfString(clean, { width }) + 22)
  ensureSpace(doc, needed)
  doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#1e293b').text(label, 42)
  doc.font('Helvetica').fontSize(8.2).fillColor('#0f172a').text(clean, 42, doc.y + 2, { width })
  doc.moveDown(0.45)
}

function drawSoilCharts(doc: Doc, soil: SoilGeotechAnalysisData): void {
  const psdSeries: ChartSeries[] = []
  soil.classifications.forEach((c, idx) => {
    const pts = c.sieveCurve
      .filter((p) => p.sieveSizeMm > 0 && Number.isFinite(p.pctPassing))
      .map((p) => ({ x: p.sieveSizeMm, y: p.pctPassing }))
      .sort((a, b) => a.x - b.x)
    if (pts.length >= 2) {
      psdSeries.push({
        name: c.sampleReference,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
        points: pts
      })
    }
  })

  const atterbergPts = soil.classifications
    .filter((c) => c.liquidLimitPct != null && c.plasticityIndexPct != null && !c.nonPlastic)
    .map((c) => ({ x: c.liquidLimitPct!, y: c.plasticityIndexPct! }))

  if (psdSeries.length > 0 || atterbergPts.length > 0) {
    ensureSpace(doc, 185)
    const chartY = doc.y
    const w = doc.page.width - 84
    if (psdSeries.length > 0 && atterbergPts.length > 0) {
      drawLineChart(doc, {
        x: 42,
        y: chartY,
        width: w * 0.52 - 4,
        height: 170,
        title: 'Soil Particle-Size Distribution (Log Scale)',
        xLabel: 'Sieve Size (mm)',
        yLabel: '% Passing',
        xScale: 'log',
        yDomain: [0, 100],
        showLegend: true,
        series: psdSeries.slice(0, 5)
      })
      drawLineChart(doc, {
        x: 42 + w * 0.52 + 4,
        y: chartY,
        width: w * 0.48 - 4,
        height: 170,
        title: 'Casagrande Plasticity Chart (A-Line)',
        xLabel: 'Liquid Limit LL (%)',
        yLabel: 'Plasticity Index PI (%)',
        xDomain: [0, 100],
        yDomain: [0, 60],
        showLegend: true,
        series: [
          {
            name: 'A-Line (PI = 0.73(LL-20))',
            color: '#94a3b8',
            dashed: true,
            points: [
              { x: 20, y: 0 },
              { x: 100, y: 58.4 }
            ]
          },
          {
            name: 'Samples',
            color: '#dc2626',
            drawLine: false,
            points: atterbergPts
          }
        ]
      })
    } else if (psdSeries.length > 0) {
      drawLineChart(doc, {
        x: 42,
        y: chartY,
        width: w,
        height: 170,
        title: 'Soil Particle-Size Distribution (Log Scale)',
        xLabel: 'Sieve Size (mm)',
        yLabel: '% Passing',
        xScale: 'log',
        yDomain: [0, 100],
        showLegend: true,
        series: psdSeries.slice(0, 6)
      })
    } else {
      drawLineChart(doc, {
        x: 42,
        y: chartY,
        width: w,
        height: 170,
        title: 'Casagrande Plasticity Chart (A-Line)',
        xLabel: 'Liquid Limit LL (%)',
        yLabel: 'Plasticity Index PI (%)',
        xDomain: [0, 100],
        yDomain: [0, 60],
        showLegend: true,
        series: [
          {
            name: 'A-Line',
            color: '#94a3b8',
            dashed: true,
            points: [
              { x: 20, y: 0 },
              { x: 100, y: 58.4 }
            ]
          },
          { name: 'Samples', color: '#dc2626', drawLine: false, points: atterbergPts }
        ]
      })
    }
    doc.y = chartY + 178
  }

  const proctorSeries: ChartSeries[] = []
  soil.proctorSummaries.slice(0, 4).forEach((p, idx) => {
    const pts = p.fittedCurve.length >= 2
      ? p.fittedCurve.map((pt) => ({ x: pt.moisturePct, y: pt.fittedDryDensityMgM3 }))
      : p.points.map((pt) => ({ x: pt.moisturePct, y: pt.dryDensityMgM3 }))
    if (pts.length >= 2) {
      proctorSeries.push({
        name: `${p.testReference} (${p.effort === 'MODIFIED' ? 'Mod.' : 'Std.'})`,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
        points: pts
      })
    }
  })

  const dcpSeries: ChartSeries[] = []
  soil.dcpSubgradeProfiles.slice(0, 4).forEach((d, idx) => {
    const pts = d.intervals.map((i) => ({ x: i.dpiMmPerBlow, y: i.depthMidMm }))
    if (pts.length >= 2) {
      dcpSeries.push({
        name: `${d.testReference} (${d.testPoint})`,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
        points: pts
      })
    }
  })

  if (proctorSeries.length > 0 || dcpSeries.length > 0) {
    ensureSpace(doc, 185)
    const chartY = doc.y
    const w = doc.page.width - 84
    if (proctorSeries.length > 0 && dcpSeries.length > 0) {
      drawLineChart(doc, {
        x: 42,
        y: chartY,
        width: w * 0.5 - 4,
        height: 170,
        title: 'Moisture–Density Compaction Curves',
        xLabel: 'Moisture Content (%)',
        yLabel: 'Dry Density (Mg/m³)',
        showLegend: true,
        series: proctorSeries
      })
      drawLineChart(doc, {
        x: 42 + w * 0.5 + 4,
        y: chartY,
        width: w * 0.5 - 4,
        height: 170,
        title: 'DCP Penetration Index vs Depth',
        xLabel: 'DPI (mm/blow)',
        yLabel: 'Depth (mm)',
        reverseY: true,
        xAxisPosition: 'top',
        showLegend: true,
        series: dcpSeries
      })
    } else if (proctorSeries.length > 0) {
      drawLineChart(doc, {
        x: 42,
        y: chartY,
        width: w,
        height: 170,
        title: 'Moisture–Density Compaction Curves',
        xLabel: 'Moisture Content (%)',
        yLabel: 'Dry Density (Mg/m³)',
        showLegend: true,
        series: proctorSeries
      })
    } else {
      drawLineChart(doc, {
        x: 42,
        y: chartY,
        width: w,
        height: 170,
        title: 'DCP Penetration Index vs Depth',
        xLabel: 'DPI (mm/blow)',
        yLabel: 'Depth (mm)',
        reverseY: true,
        xAxisPosition: 'top',
        showLegend: true,
        series: dcpSeries
      })
    }
    doc.y = chartY + 178
  }
}

function drawMaterialCategorySection(doc: Doc, cat: MaterialCategorySummary): void {
  drawSectionHeading(
    doc,
    `${cat.label} (${cat.testCount} Tests · ${cat.approvedTestCount} QA-Approved)`,
    `Pass: ${cat.passCount} · Fail: ${cat.failCount} · Warning: ${cat.warningCount} · Not Configured: ${cat.notConfiguredCount}`
  )

  // Soil & Geotech detail tables
  if (cat.category === 'SOIL' && cat.soilAnalysis) {
    const soil = cat.soilAnalysis
    if (soil.classifications.length > 0) {
      drawCompactTable(
        doc,
        ['Sample', 'Location', 'Fines %', 'LL / PL / PI', 'USCS', 'AASHTO (GI)'],
        soil.classifications.map((c) => [
          c.sampleReference,
          c.locationName ?? '—',
          fmtNum(c.finesPct, 1),
          c.nonPlastic ? 'NP' : `${fmtNum(c.liquidLimitPct, 0)} / ${fmtNum(c.plasticLimitPct, 0)} / ${fmtNum(c.plasticityIndexPct, 0)}`,
          c.uscs.symbol ?? 'Incomplete',
          c.aashto.fullSymbol ?? 'Incomplete'
        ]),
        [72, 115, 55, 95, 78, 96]
      )
    }

    if (soil.phaseProperties.length > 0) {
      drawCompactTable(
        doc,
        ['Sample', 'NMC %', 'Bulk ρ (Mg/m³)', 'Dry ρd (Mg/m³)', 'Gs', 'Void Ratio e / n% / Sr%', 'Status'],
        soil.phaseProperties.map((p) => [
          p.sampleReference,
          fmtNum(p.naturalMoisturePct, 1),
          fmtNum(p.bulkDensityMgM3, 3),
          fmtNum(p.dryDensityMgM3, 3),
          fmtNum(p.specificGravityGs, 3),
          `${fmtNum(p.voidRatio, 3)} / ${fmtNum(p.porosityPct, 1)}% / ${fmtNum(p.degreeOfSaturationPct, 1)}%`,
          p.status
        ]),
        [68, 48, 72, 72, 42, 134, 75],
        6
      )
    }

    if (soil.proctorSummaries.length > 0 || soil.fdtComparisons.length > 0) {
      if (soil.proctorSummaries.length > 0) {
        drawCompactTable(
          doc,
          ['Proctor Ref', 'Sample / Loc', 'Effort', 'MDD (Mg/m³)', 'OMC (%)', 'Standard'],
          soil.proctorSummaries.map((p) => [
            p.testReference,
            [p.sampleReference, p.locationName].filter(Boolean).join(' · ') || '—',
            p.effort,
            fmtNum(p.mddMgM3, 3),
            fmtNum(p.omcPct, 1),
            p.standardCode
          ]),
          [74, 145, 74, 72, 60, 86]
        )
      }
      if (soil.fdtComparisons.length > 0) {
        drawCompactTable(
          doc,
          ['FDT Ref', 'Location / Layer', 'Dry ρd', 'Ref MDD', 'Compaction %', 'Spec Min', 'Status'],
          soil.fdtComparisons.map((f) => [
            f.testReference,
            `${f.locationName} (${f.structureLayer || f.pointId})`,
            fmtNum(f.dryDensityMgM3, 3),
            fmtNum(f.referenceMddMgM3, 3),
            `${fmtNum(f.compactionPct, 1)}%`,
            f.specMinCompactionPct != null ? `>= ${f.specMinCompactionPct}%` : '—',
            f.complianceStatus
          ]),
          [66, 138, 54, 54, 68, 58, 73],
          6
        )
      }
    }

    if (soil.cbrSubgrade.length > 0) {
      drawCompactTable(
        doc,
        ['CBR Ref', 'Sample / Loc', 'Mode', 'Reported CBR %', 'Swell %', 'Subgrade Class (ORN 31)', 'Spec Status'],
        soil.cbrSubgrade.map((c) => [
          c.testReference,
          [c.sampleReference, c.locationName].filter(Boolean).join(' · ') || '—',
          c.soaked ? `${c.mode} Soaked` : c.mode,
          fmtNum(c.reportedCbrPct, 1),
          fmtNum(c.maxSwellPct, 2),
          c.informationalSubgradeClass ?? '—',
          c.specComplianceStatus
        ]),
        [66, 118, 72, 66, 48, 80, 61],
        6
      )
    }

    if (soil.dcpComparison.length > 0) {
      drawCompactTable(
        doc,
        ['DCP Ref', 'Point / Location', 'Depth (mm)', 'Blows', 'Mean DPI', 'Min–Max CBR Est. %', 'Layers'],
        soil.dcpComparison.map((d) => [
          d.testReference,
          `${d.locationName} (${d.testPoint})`,
          String(d.finalDepthMm),
          String(d.totalBlows),
          fmtNum(d.averageDpiMmPerBlow, 1),
          `${fmtNum(d.minCorrelatedCbrPct, 1)} – ${fmtNum(d.maxCorrelatedCbrPct, 1)}`,
          String(d.layerCount)
        ]),
        [68, 135, 62, 46, 58, 96, 46]
      )
    }

    if (soil.foundation.sptAssessments.length > 0 || soil.foundation.ucsAssessments.length > 0 || soil.foundation.dcpBearingAssessments.length > 0) {
      drawCalloutBox(doc, 'Geotechnical Separation Notice', soil.separationNotice, {
        bg: '#f8fafc',
        border: '#cbd5e1',
        title: '#1e3a8a',
        text: '#334155'
      })
      if (soil.foundation.sptAssessments.length > 0) {
        const sptRows = soil.foundation.sptAssessments.flatMap((s) =>
          s.rows.slice(0, 12).map((r) => [
            s.testReference,
            `${s.locationName} (${r.bhNo})`,
            `${r.depthFromM}–${r.depthToM} m`,
            r.isRefusal ? 'Refusal' : String(r.measuredN),
            fmtNum(r.n60, 0),
            `${fmtNum(r.qallMinKpa, 0)}–${fmtNum(r.qallMaxKpa, 0)} kPa`
          ])
        )
        drawCompactTable(doc, ['SPT Ref', 'Location / BH', 'Depth', 'N', 'N60', 'q_all Range'], sptRows, [72, 145, 70, 50, 50, 124])
      }
      if (soil.foundation.ucsAssessments.length > 0) {
        drawCompactTable(
          doc,
          ['UCS Ref', 'Sample / Loc', 'qu (kPa)', 'Cu (kPa)', 'Failure Strain %', 'Consistency'],
          soil.foundation.ucsAssessments.map((u) => [
            u.testReference,
            [u.sampleReference, u.locationName].filter(Boolean).join(' · ') || '—',
            fmtNum(u.peakStrengthKpa, 1),
            fmtNum(u.undrainedShearStrengthKpa, 1),
            fmtNum(u.strainAtFailurePct, 2),
            u.consistencyLabel ?? '—'
          ]),
          [72, 135, 66, 66, 72, 100]
        )
      }
    }

    drawSoilCharts(doc, soil)
  }

  // Fine Aggregate detail table + grading chart
  if (cat.category === 'FINE_AGGREGATE' && cat.fineAggregateAnalysis) {
    const fa = cat.fineAggregateAnalysis
    if (fa.samples.length > 0) {
      drawCompactTable(
        doc,
        ['Sample', 'FM', 'FM Class', '< 75µm %', 'SG (SSD)', 'Abs. %', 'Moisture State', 'Organic', 'Status'],
        fa.samples.map((s) => [
          s.sampleReference,
          fmtNum(s.finenessModulus, 2),
          s.fmDescriptor.split('(')[0].trim(),
          fmtNum(s.siltClayPct75Um ?? s.pctPassing0075, 1),
          fmtNum(s.bulkSgSsd, 2),
          fmtNum(s.waterAbsorptionPct, 2),
          s.moistureState.stateLabel,
          s.organicConclusion ?? '—',
          s.overallStatus
        ]),
        [54, 34, 72, 46, 46, 38, 92, 68, 61],
        8
      )
      const faSeries: ChartSeries[] = fa.samples
        .map((s, idx) => ({
          name: s.sampleReference,
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
          points: s.sieveCurve
            .filter((p) => p.sieveSizeMm > 0 && Number.isFinite(p.pctPassing))
            .map((p) => ({ x: p.sieveSizeMm, y: p.pctPassing }))
            .sort((a, b) => a.x - b.x)
        }))
        .filter((s) => s.points.length >= 2)
      if (faSeries.length > 0) {
        ensureSpace(doc, 175)
        const cy = doc.y
        drawLineChart(doc, {
          x: 42,
          y: cy,
          width: doc.page.width - 84,
          height: 162,
          title: 'Fine Aggregate Particle-Size Grading Curves',
          xLabel: 'Sieve Size (mm)',
          yLabel: '% Passing',
          xScale: 'log',
          yDomain: [0, 100],
          showLegend: true,
          series: faSeries.slice(0, 6)
        })
        doc.y = cy + 170
      }
    }
  }

  // Coarse Aggregate detail table + grading chart
  if (cat.category === 'COARSE_AGGREGATE' && cat.coarseAggregateAnalysis) {
    const ca = cat.coarseAggregateAnalysis
    if (ca.samples.length > 0) {
      drawCompactTable(
        doc,
        ['Sample', 'SG (SSD)', 'Abs %', 'FI %', 'EI %', 'ACV %', 'AIV %', 'TFV Dry/Soak', 'LA Loss %', 'Status'],
        ca.samples.map((s) => [
          s.sampleReference,
          fmtNum(s.bulkSgSsd, 2),
          fmtNum(s.waterAbsorptionPct, 2),
          fmtNum(s.flakinessIndexPct, 1),
          fmtNum(s.elongationIndexPct, 1),
          fmtNum(s.acvPct, 1),
          fmtNum(s.aivPct, 1),
          `${fmtNum(s.tfvDryKn, 0)}/${fmtNum(s.tfvSoakedKn, 0)} kN`,
          fmtNum(s.laAbrasionLossPct, 1),
          s.overallStatus
        ]),
        [54, 44, 38, 36, 36, 40, 40, 82, 52, 89],
        9
      )
      const caSeries: ChartSeries[] = ca.samples
        .map((s, idx) => ({
          name: s.sampleReference,
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
          points: s.sieveCurve
            .filter((p) => p.sieveSizeMm > 0 && Number.isFinite(p.pctPassing))
            .map((p) => ({ x: p.sieveSizeMm, y: p.pctPassing }))
            .sort((a, b) => a.x - b.x)
        }))
        .filter((s) => s.points.length >= 2)
      if (caSeries.length > 0) {
        ensureSpace(doc, 175)
        const cy = doc.y
        drawLineChart(doc, {
          x: 42,
          y: cy,
          width: doc.page.width - 84,
          height: 162,
          title: 'Coarse Aggregate Particle-Size Grading Curves',
          xLabel: 'Sieve Size (mm)',
          yLabel: '% Passing',
          xScale: 'log',
          yDomain: [0, 100],
          showLegend: true,
          series: caSeries.slice(0, 6)
        })
        doc.y = cy + 170
      }
    }
  }

  // Concrete detail tables + structural non-certification warning
  if (cat.category === 'CONCRETE' && cat.concreteAnalysis) {
    const conc = cat.concreteAnalysis
    drawCalloutBox(doc, 'Structural Engineering Safeguard', conc.structuralAdequacyDisclaimer, {
      bg: '#fffbeb',
      border: '#fcd34d',
      title: '#92400e',
      text: '#78350f'
    })
    if (conc.batches.length > 0) {
      drawCompactTable(
        doc,
        ['Batch Ref', 'Grade / Mix', 'Age (d)', 'Specimens', 'Mean MPa', 'Min–Max MPa', 'Target MPa', 'Status'],
        conc.batches.map((b) => [
          b.testReference,
          `${b.concreteGrade} (${b.mixLabel || '—'})`,
          b.ageDays != null ? String(b.ageDays) : '—',
          String(b.specimenCount),
          fmtNum(b.averageStrengthMpa, 1),
          `${fmtNum(b.minStrengthMpa, 1)}–${fmtNum(b.maxStrengthMpa, 1)}`,
          fmtNum(b.targetStrengthMpa, 1),
          b.complianceStatus
        ]),
        [68, 105, 42, 52, 56, 72, 56, 60],
        7
      )
    }
    if (conc.reboundHammerSummaries.length > 0) {
      drawCompactTable(
        doc,
        ['NDT Ref', 'Element', 'Orientation', 'Readings', 'Corrected RN', 'Outliers', 'Spec Status'],
        conc.reboundHammerSummaries.map((r) => [
          r.testReference,
          r.concreteElementId || r.locationName,
          r.orientation,
          String(r.count),
          fmtNum(r.correctedReboundNumber, 1),
          String(r.outlierCount),
          r.specComplianceStatus
        ]),
        [68, 120, 72, 50, 72, 48, 81],
        6
      )
    }
  }

  // Road Base & Sub-base summary
  if (cat.category === 'ROAD_MATERIALS' && cat.roadMaterialsAnalysis) {
    const road = cat.roadMaterialsAnalysis
    if (road.samples.length > 0) {
      drawCompactTable(
        doc,
        ['Sample', 'Nature', 'GM / PI', 'CBR %', 'Swell %', 'ACV / AIV', 'LA Loss %', 'Status'],
        road.samples.map((s) => [
          s.sampleReference,
          s.materialNature === 'CRUSHED_STONE_AGGREGATE' ? 'Crushed Stone' : s.materialNature === 'COMPOSITE' ? 'Composite' : 'Natural Soil',
          `${fmtNum(s.gradingModulus, 2)} / ${fmtNum(s.plasticityIndexPct, 0)}`,
          fmtNum(s.cbrReportedPct, 1),
          fmtNum(s.maxSwellPct, 2),
          `${fmtNum(s.acvPct, 1)} / ${fmtNum(s.aivPct, 1)}`,
          fmtNum(s.laAbrasionLossPct, 1),
          s.overallStatus
        ]),
        [56, 78, 72, 46, 46, 68, 54, 91],
        7
      )
    }
  }

  // Traceable compliance metrics table
  if (cat.metrics.length > 0) {
    drawCompactTable(
      doc,
      ['Test / Sample', 'Parameter', 'Value', 'Method / Engine', 'Standard & Limits', 'Status'],
      cat.metrics.slice(0, 60).map((m) => [
        `${m.source.testReference} (${m.source.sampleReference ?? m.source.locationName ?? '—'})`,
        m.parameterLabel,
        `${m.calculatedValue ?? '—'}${m.unit ? ` ${m.unit}` : ''}`,
        `${m.calculationMethod} (v${m.engineVersion})`,
        m.specName ? `${m.specName}: ${m.acceptanceLimitsText}` : m.acceptanceLimitsText,
        m.complianceStatus
      ]),
      [96, 102, 58, 92, 102, 61],
      5
    )
  }

  // Grading envelope summary if present
  if (cat.gradingEvaluations.length > 0) {
    drawCompactTable(
      doc,
      ['Test Ref', 'Sample', 'Envelope Set', 'Test Type', 'Sieves Checked', 'Overall Status'],
      cat.gradingEvaluations.map((g) => [
        g.source.testReference,
        g.source.sampleReference ?? '—',
        g.specificationSetName,
        g.testTypeCode,
        String(g.rows.length),
        g.overallStatus
      ]),
      [72, 72, 130, 96, 68, 73],
      5
    )
  }
}

function drawSignOffAndDisclaimers(doc: Doc, settings: AppSettings, signOff: ReportSignOff): void {
  const prof = resolveLabBranding(settings)
  ensureSpace(doc, 138)

  drawSectionHeading(doc, 'Laboratory Conditions & Authorised Sign-Off')
  doc.font('Helvetica').fontSize(7.6).fillColor('#475569').text(prof.disclaimer1, 42, doc.y, { width: doc.page.width - 84 })
  doc.font('Helvetica').fontSize(7.6).fillColor('#475569').text(prof.disclaimer2, 42, doc.y + 2, { width: doc.page.width - 84 })
  doc.moveDown(0.5)

  if (signOff.notes) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155').text('Report Notes: ', 42, doc.y, { continued: true })
    doc.font('Helvetica').fillColor('#0f172a').text(signOff.notes, { width: doc.page.width - 84 })
    doc.moveDown(0.4)
  }

  ensureSpace(doc, 76)
  const y = doc.y
  const w = (doc.page.width - 84) / 3
  const cols: { label: string; val: string; sig?: string | null; isApprover?: boolean }[] = [
    { label: 'Prepared by', val: signOff.preparedBy || '—', sig: signOff.preparedBySignature },
    { label: 'Reviewed by', val: signOff.checkedBy || 'Pending review', sig: signOff.checkedBySignature },
    { label: 'Approved by', val: signOff.approvedBy || 'Pending approval', sig: signOff.approvedBySignature, isApprover: true }
  ]

  cols.forEach((c, idx) => {
    const x = 42 + idx * w
    doc.rect(x, y, w - 6, 62).strokeColor('#cbd5e1').lineWidth(0.7).stroke()
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#64748b').text(c.label.toUpperCase(), x + 6, y + 6)
    if (prof.showSignatures) {
      drawDataUrlImage(doc, c.sig, x + 8, y + 17, w - 26, 26)
    }
    if (prof.showStamp && c.isApprover && signOff.approvedBy) {
      drawDataUrlImage(doc, signOff.approvedByStamp || signOff.laboratoryStamp, x + w - 56, y + 6, 46, 46)
    }
    doc.font('Helvetica').fontSize(8.2).fillColor('#0f172a').text(c.val, x + 6, y + 46, { width: w - 18, ellipsis: true })
  })
  doc.y = y + 68
}

function stampAnalysisFooters(doc: Doc, settings: AppSettings, signOff: ReportSignOff): void {
  const prof = resolveLabBranding(settings)
  const range = doc.bufferedPageRange()
  const prefix = prof.reportFooter ? `${prof.reportFooter} · ` : ''
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    const y = doc.page.height - 32
    doc
      .font('Helvetica')
      .fontSize(7.4)
      .fillColor('#64748b')
      .text(
        `${prefix}MyLab · ${signOff.reportReference} (Rev ${signOff.revisionNo}) · Page ${i + 1} of ${range.count}`,
        42,
        y,
        { width: doc.page.width - 84, align: 'center' }
      )
  }
}

/**
 * Renders the dedicated Engineering Analysis & Technical Assessment PDF report
 * from precomputed backend data without modifying or duplicating scientific calculations.
 */
export function renderEngineeringAnalysisPdf(payload: EngineeringAnalysisPdfPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true })
    const chunks: Buffer[] = []
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const { settings, project, clientName, clientAddress, clientContact, data, signOff } = payload
    const prof = resolveLabBranding(settings)

    drawBannerHeader(
      doc,
      settings,
      signOff,
      `${project.reference} — ${project.name} (${data.approvedOnly ? 'QA-Approved Results Only' : 'Includes Unapproved Calculated Results'})`
    )

    // 1. Project & Specification Metadata
    drawKvPairs(doc, [
      ['Client', clientName || '—'],
      ['Project Reference', `${project.reference} — ${project.name}`],
      ['Client Contact', [clientAddress, clientContact].filter(Boolean).join(' · ') || '—'],
      ['Project Location', project.location || '—'],
      ['Project Type', project.projectType || '—'],
      ['Specification Set', data.selectedSpecificationSetName || 'Default / Active Limits'],
      ['Testing Scope', data.approvedOnly ? 'QA-Approved & Released Only' : 'All Calculated Lab & Field Results'],
      ['Issued By Laboratory', prof.name]
    ])

    drawCalloutBox(doc, 'Engineering Authority & Non-Certification Notice', data.nonCertificationDisclaimer, {
      bg: '#fffbeb',
      border: '#fcd34d',
      title: '#92400e',
      text: '#78350f'
    })

    // 2. Material Compliance Scorecard
    drawSectionHeading(
      doc,
      '1. Material Compliance Scorecard',
      `Assessment Engine v${data.projectAssessment.engineVersion} · Generated ${data.generatedAt.slice(0, 10)}`
    )
    const activeOverview = data.projectAssessment.materialOverview
    drawCompactTable(
      doc,
      ['Material Category', 'Tests', 'Approved', 'Samples', 'Pass', 'Fail', 'Warn', 'No Spec', 'Assessment'],
      activeOverview.map((m) => [
        m.label,
        String(m.testCount),
        String(m.approvedTestCount),
        String(m.sampleCount),
        String(m.passCount),
        String(m.failCount),
        String(m.warningCount),
        String(m.notConfiguredCount),
        m.latestAssessmentStatus
      ]),
      [136, 40, 50, 46, 38, 38, 38, 48, 77],
      5
    )

    const awaitingMods = data.materialSummaries.filter((c) => c.availability === 'AWAITING_TEST_MODULES')
    if (awaitingMods.length > 0) {
      doc
        .font('Helvetica')
        .fontSize(7.4)
        .fillColor('#64748b')
        .text(
          `Modules awaiting laboratory test schemas (excluded from failure scoring): ${awaitingMods.map((c) => c.label).join(', ')}.`,
          42,
          doc.y,
          { width: doc.page.width - 84 }
        )
      doc.moveDown(0.4)
    }

    // 3. Site-Wide Location Matrix & Cross-Location Variations
    if (data.projectAssessment.locationMatrix.length > 0) {
      drawSectionHeading(doc, '2. Site-Wide Investigation & Location Comparison')
      drawCompactTable(
        doc,
        ['Location', 'BH / GW', 'Samples', 'Tests', 'USCS / AASHTO', 'CBR / FDT / Concrete', 'Pass/Fail', 'Attention'],
        data.projectAssessment.locationMatrix.map((l) => {
          const indices = [
            l.cbrRangePct ? `CBR ${l.cbrRangePct}%` : '',
            l.fdtMeanCompactionPct != null ? `FDT ${l.fdtMeanCompactionPct}%` : '',
            l.concreteMeanMpa != null ? `Conc ${l.concreteMeanMpa} MPa` : ''
          ]
            .filter(Boolean)
            .join(' · ')
          return [
            l.locationName,
            `${l.boreholeCount} (${l.shallowestGroundwaterM != null ? `${l.shallowestGroundwaterM}m` : '—'})`,
            String(l.sampleCount),
            `${l.approvedTests}/${l.totalTests}`,
            [l.uscsSymbols.join(','), l.aashtoSymbols.join(',')].filter(Boolean).join(' / ') || '—',
            indices || '—',
            `${l.passCount} / ${l.failCount}`,
            l.attentionLevel
          ]
        }),
        [86, 52, 42, 42, 72, 108, 44, 65],
        7
      )
    }

    if (data.projectAssessment.propertyVariations.length > 0) {
      drawSectionHeading(doc, 'Cross-Location Property Variation (>= 30% Spread Flagged)')
      drawCompactTable(
        doc,
        ['Parameter', 'Unit', 'n', 'Min (Loc)', 'Mean', 'Max (Loc)', 'Spread %'],
        data.projectAssessment.propertyVariations.map((v) => [
          v.parameterLabel,
          v.unit || '—',
          String(v.sampleCount),
          `${fmtNum(v.minValue, 2)} (${v.minLocation})`,
          fmtNum(v.meanValue, 2),
          `${fmtNum(v.maxValue, 2)} (${v.maxLocation})`,
          v.spreadPct != null ? `${v.spreadPct}%${v.highVariationFlag ? ' HIGH' : ''}` : '—'
        ]),
        [118, 36, 26, 102, 50, 102, 77],
        6
      )
    }

    // 4. Unsuitable Material Flags & Investigation Gaps
    if (data.projectAssessment.unsuitableMaterials.length > 0) {
      drawSectionHeading(doc, '3. Unsuitable / Non-Compliant Material Flags')
      drawCompactTable(
        doc,
        ['Severity', 'Material', 'Location / Ref', 'Finding', 'Recommended Action'],
        data.projectAssessment.unsuitableMaterials.map((u) => [
          u.severity.toUpperCase(),
          u.materialCategory,
          [u.locationName, u.sampleReference, u.sourceTestRef].filter(Boolean).join(' · '),
          u.reason,
          u.suggestedAction
        ]),
        [46, 72, 102, 152, 139],
        0
      )
    }

    if (data.projectAssessment.investigationGaps.length > 0) {
      drawSectionHeading(doc, '4. Investigation & Data Completeness Gaps')
      drawCompactTable(
        doc,
        ['Severity', 'Category', 'Location / Ref', 'Observation'],
        data.projectAssessment.investigationGaps.slice(0, 40).map((g) => [
          g.severity.toUpperCase(),
          g.category,
          [g.locationName, g.reference].filter(Boolean).join(' · '),
          g.message
        ]),
        [48, 106, 110, 247],
        0
      )
    }

    // 5. Material-Level Technical Summaries & Charts
    const populatedCategories = data.materialSummaries.filter((c) => c.availability === 'ACTIVE' && c.testCount > 0)
    populatedCategories.forEach((cat) => drawMaterialCategorySection(doc, cat))

    // 6. Authorised Engineer Observations, Findings, Recommendations & Sign-Off History
    if (data.selectedAssessment) {
      const a = data.selectedAssessment
      drawSectionHeading(
        doc,
        `5. Authorised Engineering Assessment: ${a.title}`,
        `Scope: ${a.scope} (${a.materialCategory}) · Status: ${a.status}${a.specificationSetName ? ` · Spec: ${a.specificationSetName}` : ''}`
      )
      drawNarrativeBlock(doc, 'Observations', a.observations)
      drawNarrativeBlock(doc, 'Engineering Findings', a.findings)
      drawNarrativeBlock(doc, 'Recommendations', a.recommendations)
      drawNarrativeBlock(doc, 'Unsuitable Materials Commentary', a.unsuitableMaterialsNote)
      drawNarrativeBlock(doc, 'Assumptions & Limitations', a.limitations)

      if (a.reviews && a.reviews.length > 0) {
        drawCompactTable(
          doc,
          ['Action', 'From -> To', 'Acted By', 'Date', 'Comments'],
          a.reviews.map((r) => [
            r.action,
            `${r.fromStatus} -> ${r.toStatus}`,
            r.actedByName ?? '—',
            r.actedAt.slice(0, 10),
            r.comments || '—'
          ]),
          [82, 118, 96, 62, 153]
        )
      }
    } else if (data.projectAssessment.preliminaryObservations.length > 0) {
      drawSectionHeading(
        doc,
        '5. Preliminary Automated Observations (Pending Authorised Engineer Review)',
        'No saved Engineering Assessment record was linked to this report.'
      )
      data.projectAssessment.preliminaryObservations.forEach((obs) => {
        ensureSpace(doc, 18)
        doc.font('Helvetica').fontSize(8.2).fillColor('#0f172a').text(`• ${obs}`, 46, doc.y, { width: doc.page.width - 92 })
        doc.moveDown(0.25)
      })
      doc.moveDown(0.3)
    }

    // 7. Disclaimers & Signatures
    drawSignOffAndDisclaimers(doc, settings, signOff)
    stampAnalysisFooters(doc, settings, signOff)

    doc.end()
  })
}
