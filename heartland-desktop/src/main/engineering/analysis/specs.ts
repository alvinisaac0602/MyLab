export function evaluateSpecLimit(
  limit: { minValue: number | null; maxValue: number | null },
  actualValue: number | null
): 'PASS' | 'FAIL' | 'NOT_EVALUATED' {
  if (actualValue == null || !Number.isFinite(actualValue)) return 'NOT_EVALUATED'
  if (limit.minValue != null && actualValue < limit.minValue) return 'FAIL'
  if (limit.maxValue != null && actualValue > limit.maxValue) return 'FAIL'
  return 'PASS'
}
