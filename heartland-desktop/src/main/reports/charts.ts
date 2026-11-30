import type PDFDocument from 'pdfkit'

type Doc = InstanceType<typeof PDFDocument>

export interface ChartSeries {
  name: string
  color: string
  dashed?: boolean
  drawLine?: boolean
  points: { x: number; y: number }[]
}

export interface ChartOptions {
  x: number
  y: number
  width: number
  height: number
  title: string
  xLabel: string
  yLabel: string
  xScale?: 'linear' | 'log'
  xAxisPosition?: 'bottom' | 'top'
  xDomain?: [number, number]
  reverseY?: boolean
  yDomain?: [number, number]
  showLegend?: boolean
  referenceLinesX?: { x: number; label: string }[]
  series: ChartSeries[]
}

export function drawLineChart(doc: Doc, opts: ChartOptions): void {
  const xScale = opts.xScale ?? 'linear'
  const xTop = opts.xAxisPosition === 'top'
  const showLegend = !!opts.showLegend
  const padL = 48
  const padR = 16
  const padT = xTop ? 42 : 24
  const padB = xTop ? (showLegend ? 26 : 14) : showLegend ? 46 : 34
  const px = opts.x + padL
  const py = opts.y + padT
  const pw = opts.width - padL - padR
  const ph = opts.height - padT - padB

  const cleanSeries = opts.series.map((s) => ({
    ...s,
    points: s.points.filter(
      (p) => Number.isFinite(p.x) && Number.isFinite(p.y) && (xScale !== 'log' || p.x > 0)
    )
  }))
  const allPts = cleanSeries.flatMap((s) => s.points)

  doc.save()
  doc.fontSize(9).font('Helvetica-Bold').fillColor('#0f172a').text(opts.title, opts.x, opts.y + (xTop ? 2 : 4), {
    width: opts.width,
    align: 'center'
  })

  if (allPts.length < 2) {
    doc.rect(px, py, pw, ph).strokeColor('#cbd5e1').lineWidth(0.8).stroke()
    doc.fontSize(8).font('Helvetica').fillColor('#64748b').text('Insufficient data points for chart', px, py + ph / 2 - 5, {
      width: pw,
      align: 'center'
    })
    doc.restore()
    return
  }

  const tx = (v: number) => (xScale === 'log' ? Math.log10(v) : v)
  const rawXMin = opts.xDomain ? tx(opts.xDomain[0]) : Math.min(...allPts.map((p) => tx(p.x)))
  const rawXMax = opts.xDomain ? tx(opts.xDomain[1]) : Math.max(...allPts.map((p) => tx(p.x)))
  const xMin = rawXMin === rawXMax ? (rawXMin === 0 ? 0 : rawXMin - 1) : rawXMin
  const xMax = rawXMin === rawXMax ? (rawXMin === 0 ? 100 : rawXMax + 1) : rawXMax

  const rawYMin = opts.yDomain ? opts.yDomain[0] : Math.min(...allPts.map((p) => p.y))
  const rawYMax = opts.yDomain ? opts.yDomain[1] : Math.max(...allPts.map((p) => p.y))
  const yPad = rawYMin === rawYMax ? 1 : (rawYMax - rawYMin) * 0.08
  const yMin = opts.yDomain ? opts.yDomain[0] : rawYMin - yPad
  const yMax = opts.yDomain ? opts.yDomain[1] : rawYMax + yPad

  const mapX = (v: number) => px + ((tx(v) - xMin) / (xMax - xMin)) * pw
  const mapY = (v: number) => {
    const frac = (v - yMin) / (yMax - yMin)
    return opts.reverseY ? py + frac * ph : py + (1 - frac) * ph
  }

  // Grid & axes
  const ticks = 4
  doc.lineWidth(0.5).strokeColor('#e2e8f0')
  for (let i = 0; i <= ticks; i++) {
    const f = i / ticks
    const gy = py + f * ph
    doc.moveTo(px, gy).lineTo(px + pw, gy).stroke()
    const yVal = opts.reverseY ? yMin + f * (yMax - yMin) : yMax - f * (yMax - yMin)
    const yText = Math.abs(yVal) < 1e-6 ? '0.0' : yVal.toFixed(1)
    doc.fontSize(7).font('Helvetica').fillColor('#475569').text(yText, opts.x, gy - 4, {
      width: padL - 6,
      align: 'right'
    })

    const gx = px + f * pw
    doc.moveTo(gx, py).lineTo(gx, py + ph).stroke()
    const txVal = xMin + f * (xMax - xMin)
    const xVal = xScale === 'log' ? 10 ** txVal : txVal
    const xText = Math.abs(xVal) < 1e-6 ? '0' : xVal >= 10 ? xVal.toFixed(1) : xVal >= 1 ? xVal.toFixed(2) : xVal.toFixed(3)
    const xTickY = xTop ? py - 11 : py + ph + 4
    doc.text(xText, gx - 20, xTickY, { width: 40, align: 'center' })
  }

  doc.rect(px, py, pw, ph).strokeColor('#94a3b8').lineWidth(0.8).stroke()
  if (xTop) {
    doc.strokeColor('#475569').lineWidth(1.1)
    doc.moveTo(px, py).lineTo(px + pw, py).stroke()
    doc.moveTo(px, py).lineTo(px, py + ph).stroke()
  }

  // Reference lines
  for (const ref of opts.referenceLinesX ?? []) {
    const rx = mapX(ref.x)
    if (rx >= px && rx <= px + pw) {
      doc.save().dash(3, { space: 3 }).strokeColor('#94a3b8').lineWidth(0.8).moveTo(rx, py).lineTo(rx, py + ph).stroke().undash().restore()
      doc.fontSize(6.5).fillColor('#64748b').text(ref.label, rx + 2, py + 3)
    }
  }

  // Plot series
  for (const s of cleanSeries) {
    if (s.points.length === 0) continue
    if (s.drawLine !== false && s.points.length >= 2) {
      doc.save().strokeColor(s.color).lineWidth(1.4)
      if (s.dashed) doc.dash(4, { space: 3 })
      doc.moveTo(mapX(s.points[0].x), mapY(s.points[0].y))
      for (let i = 1; i < s.points.length; i++) {
        doc.lineTo(mapX(s.points[i].x), mapY(s.points[i].y))
      }
      doc.stroke()
      if (s.dashed) doc.undash()
      doc.restore()
    }
    if (s.drawLine === false || s.points.length <= 15) {
      doc.fillColor(s.color)
      for (const p of s.points) {
        doc.circle(mapX(p.x), mapY(p.y), 2.3).fill()
      }
    }
  }

  // Axis labels
  const xLabelY = xTop ? opts.y + 16 : py + ph + 17
  doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#334155').text(opts.xLabel, px, xLabelY, {
    width: pw,
    align: 'center'
  })
  doc.save()
  doc.rotate(-90, { origin: [opts.x + 10, py + ph / 2] })
  doc.text(opts.yLabel, opts.x + 10 - ph / 2, py + ph / 2 - 4, { width: ph, align: 'center' })
  doc.restore()

  // Legend
  if (showLegend && cleanSeries.length > 0) {
    let lx = px
    const ly = xTop ? py + ph + 8 : py + ph + 30
    doc.fontSize(7).font('Helvetica')
    for (const s of cleanSeries) {
      const labelW = Math.min(110, doc.widthOfString(s.name) + 18)
      if (lx + labelW > px + pw) break
      doc.save().strokeColor(s.color).lineWidth(2).moveTo(lx, ly + 4).lineTo(lx + 10, ly + 4).stroke().restore()
      doc.fillColor('#334155').text(s.name, lx + 13, ly, { width: labelW - 14, lineBreak: false })
      lx += labelW
    }
  }

  doc.restore()
}
