export interface ProctorCurvePoint {
  x: number
  y: number
  isMeasured: boolean
}

export interface ProctorCurveAnalysis {
  curve: ProctorCurvePoint[]
  peakX: number
  peakY: number
  isInteriorPeak: boolean
}

/**
 * Generates a smooth interpolating curve passing directly through every
 * measured (x, y) compaction point using a natural cubic spline, and computes
 * the exact highest point (peakX = OMC, peakY = MDD) along that curve.
 * Falls back to piecewise linear segments if fewer than 3 points exist or
 * if adjacent moisture values are identical/non-increasing.
 */
export function analyzeSmoothProctorCurve(
  points: { x: number; y: number }[],
  samplesPerSegment = 12
): ProctorCurveAnalysis | null {
  const pts = points
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => a.x - b.x)

  const n = pts.length
  if (n === 0) return null
  if (n === 1) {
    return {
      curve: [{ x: pts[0].x, y: pts[0].y, isMeasured: true }],
      peakX: pts[0].x,
      peakY: pts[0].y,
      isInteriorPeak: false
    }
  }

  const steps = Math.max(2, Math.floor(samplesPerSegment))
  const h: number[] = []
  let strictlyIncreasing = true
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x
    h.push(dx)
    if (dx <= 1e-9) strictlyIncreasing = false
  }

  const minX = pts[0].x
  const maxX = pts[n - 1].x

  if (n === 2 || !strictlyIncreasing) {
    const out: ProctorCurvePoint[] = []
    let peak = pts[0]
    for (let i = 0; i < n; i++) {
      if (pts[i].y > peak.y) peak = pts[i]
    }
    for (let i = 0; i < n - 1; i++) {
      out.push({ x: pts[i].x, y: pts[i].y, isMeasured: true })
      const dx = h[i]
      if (dx > 1e-9) {
        const dy = pts[i + 1].y - pts[i].y
        for (let k = 1; k < steps; k++) {
          const frac = k / steps
          out.push({
            x: pts[i].x + dx * frac,
            y: pts[i].y + dy * frac,
            isMeasured: false
          })
        }
      }
    }
    out.push({ x: pts[n - 1].x, y: pts[n - 1].y, isMeasured: true })
    const isInteriorPeak = peak.x > minX + 1e-9 && peak.x < maxX - 1e-9
    return { curve: out, peakX: peak.x, peakY: peak.y, isInteriorPeak }
  }

  // Natural cubic spline second derivatives M (M[0] = M[n-1] = 0)
  const m = new Array<number>(n).fill(0)
  const interior = n - 2
  const lower = new Array<number>(interior).fill(0)
  const diag = new Array<number>(interior).fill(0)
  const upper = new Array<number>(interior).fill(0)
  const rhs = new Array<number>(interior).fill(0)

  for (let idx = 0; idx < interior; idx++) {
    const i = idx + 1
    lower[idx] = idx > 0 ? h[i - 1] : 0
    diag[idx] = 2 * (h[i - 1] + h[i])
    upper[idx] = idx < interior - 1 ? h[i] : 0
    rhs[idx] = 6 * ((pts[i + 1].y - pts[i].y) / h[i] - (pts[i].y - pts[i - 1].y) / h[i - 1])
  }

  // Thomas tridiagonal solver
  for (let idx = 1; idx < interior; idx++) {
    const w = lower[idx] / diag[idx - 1]
    diag[idx] -= w * upper[idx - 1]
    rhs[idx] -= w * rhs[idx - 1]
  }
  m[n - 2] = rhs[interior - 1] / diag[interior - 1]
  for (let idx = interior - 2; idx >= 0; idx--) {
    m[idx + 1] = (rhs[idx] - upper[idx] * m[idx + 2]) / diag[idx]
  }

  const evalSegment = (i: number, t: number): number => {
    const hi = h[i]
    const dt = hi - t
    const mi = m[i]
    const mNext = m[i + 1]
    return (
      (mi * dt * dt * dt + mNext * t * t * t) / (6 * hi) +
      (pts[i].y / hi - (mi * hi) / 6) * dt +
      (pts[i + 1].y / hi - (mNext * hi) / 6) * t
    )
  }

  // Find exact global maximum across measured points and interior stationary roots S'_i(t) = 0
  let peakX = pts[0].x
  let peakY = pts[0].y
  for (let i = 1; i < n; i++) {
    if (pts[i].y > peakY) {
      peakY = pts[i].y
      peakX = pts[i].x
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const hi = h[i]
    const mi = m[i]
    const mNext = m[i + 1]
    const A = (mNext - mi) / (2 * hi)
    const B = mi
    const C = (pts[i + 1].y - pts[i].y) / hi - ((2 * mi + mNext) * hi) / 6

    const candidates: number[] = []
    if (Math.abs(A) < 1e-12) {
      if (Math.abs(B) > 1e-12) candidates.push(-C / B)
    } else {
      const disc = B * B - 4 * A * C
      if (disc >= 0) {
        const root = Math.sqrt(disc)
        candidates.push((-B - root) / (2 * A), (-B + root) / (2 * A))
      }
    }

    const eps = 1e-9 * hi
    for (const t of candidates) {
      if (t > eps && t < hi - eps) {
        const y = evalSegment(i, t)
        if (y > peakY) {
          peakY = y
          peakX = pts[i].x + t
        }
      }
    }
  }

  const isInteriorPeak = peakX > minX + 1e-9 && peakX < maxX - 1e-9

  const out: ProctorCurvePoint[] = []
  for (let i = 0; i < n - 1; i++) {
    const hi = h[i]
    const segPts: ProctorCurvePoint[] = [{ x: pts[i].x, y: pts[i].y, isMeasured: true }]
    for (let k = 1; k < steps; k++) {
      const t = (hi * k) / steps
      segPts.push({ x: pts[i].x + t, y: evalSegment(i, t), isMeasured: false })
    }
    if (isInteriorPeak && peakX > pts[i].x + 1e-9 && peakX < pts[i + 1].x - 1e-9) {
      const nearExisting = segPts.some((p) => Math.abs(p.x - peakX) <= 1e-6)
      if (!nearExisting && Math.abs(pts[i + 1].x - peakX) > 1e-6) {
        segPts.push({ x: peakX, y: peakY, isMeasured: false })
        segPts.sort((a, b) => a.x - b.x)
      }
    }
    out.push(...segPts)
  }
  out.push({ x: pts[n - 1].x, y: pts[n - 1].y, isMeasured: true })

  return { curve: out, peakX, peakY, isInteriorPeak }
}

/**
 * Generates a smooth interpolating curve passing directly through every
 * measured (x, y) compaction point using a natural cubic spline.
 */
export function buildSmoothProctorCurve(
  points: { x: number; y: number }[],
  samplesPerSegment = 12
): ProctorCurvePoint[] {
  return analyzeSmoothProctorCurve(points, samplesPerSegment)?.curve ?? []
}
