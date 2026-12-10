import type { ComplianceStatus, GradingEnvelopeEvalRow } from '@shared/engineeringAnalysis'

export function evaluateSpecLimit(
  limit: { minValue: number | null; maxValue: number | null },
  actualValue: number | null
): 'PASS' | 'FAIL' | 'NOT_EVALUATED' {
  if (actualValue == null || !Number.isFinite(actualValue)) return 'NOT_EVALUATED'
  if (limit.minValue != null && actualValue < limit.minValue) return 'FAIL'
  if (limit.maxValue != null && actualValue > limit.maxValue) return 'FAIL'
  return 'PASS'
}

/**
 * Extracts a top-level or nested dotted parameter (e.g. "dry.tfvKn", "statistics.meanCompactionPct")
 * from a test's calculated result JSON object.
 */
export function extractParameterValue(res: Record<string, unknown> | null | undefined, parameterKey: string): number | string | null {
  if (!res || !parameterKey) return null
  const parts = parameterKey.split('.')
  let cur: unknown = res
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object' || Array.isArray(cur)) return null
    cur = (cur as Record<string, unknown>)[part]
  }
  if (typeof cur === 'number') return Number.isFinite(cur) ? cur : null
  if (typeof cur === 'string') return cur.trim() || null
  return null
}

export function evaluateQualitativeSpec(
  allowedValues: string[],
  actualValue: string | null
): 'PASS' | 'FAIL' | 'NOT_EVALUATED' {
  if (!actualValue || allowedValues.length === 0) return 'NOT_EVALUATED'
  const normActual = actualValue.trim().toUpperCase()
  return allowedValues.some((v) => v.trim().toUpperCase() === normActual) ? 'PASS' : 'FAIL'
}

export function evaluateGradingEnvelope(
  sieveRows: { sieveSizeMm: number; pctPassing: number }[],
  envelope: { sieveSizeMm: number; minPassingPct: number | null; maxPassingPct: number | null }[],
  toleranceRatio = 0.03
): { overallStatus: ComplianceStatus; rows: GradingEnvelopeEvalRow[] } {
  if (envelope.length === 0) {
    return { overallStatus: 'NOT_CONFIGURED', rows: [] }
  }

  const sortedEnv = [...envelope].sort((a, b) => b.sieveSizeMm - a.sieveSizeMm)
  let anyFail = false
  let anyMissing = false
  let evaluatedCount = 0

  const rows: GradingEnvelopeEvalRow[] = sortedEnv.map((pt) => {
    const tol = Math.max(0.002, pt.sieveSizeMm * toleranceRatio)
    const match = sieveRows.find((r) => Math.abs(r.sieveSizeMm - pt.sieveSizeMm) <= tol)
    if (!match || !Number.isFinite(match.pctPassing)) {
      anyMissing = true
      return {
        sieveSizeMm: pt.sieveSizeMm,
        actualPctPassing: null,
        minPassingPct: pt.minPassingPct,
        maxPassingPct: pt.maxPassingPct,
        status: 'INSUFFICIENT_DATA'
      }
    }
    evaluatedCount++
    const v = evaluateSpecLimit({ minValue: pt.minPassingPct, maxValue: pt.maxPassingPct }, match.pctPassing)
    if (v === 'FAIL') anyFail = true
    return {
      sieveSizeMm: pt.sieveSizeMm,
      actualPctPassing: match.pctPassing,
      minPassingPct: pt.minPassingPct,
      maxPassingPct: pt.maxPassingPct,
      status: v === 'PASS' ? 'PASS' : v === 'FAIL' ? 'FAIL' : 'INSUFFICIENT_DATA'
    }
  })

  let overallStatus: ComplianceStatus = 'PASS'
  if (evaluatedCount === 0) overallStatus = 'INSUFFICIENT_DATA'
  else if (anyFail) overallStatus = 'FAIL'
  else if (anyMissing) overallStatus = 'WARNING'

  return { overallStatus, rows }
}
