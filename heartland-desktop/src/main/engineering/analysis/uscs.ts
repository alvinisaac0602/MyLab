export interface UscsInput {
  pctPassing475: number | null
  pctPassing075: number | null
  cu: number | null
  cc: number | null
  ll: number | null
  pi: number | null
  nonPlastic: boolean | null
}

export interface UscsOutput {
  status: 'CLASSIFIED' | 'INCOMPLETE'
  symbol: string | null
  groupName: string
  notes: string
}

const GROUP_NAMES: Record<string, string> = {
  GW: 'Well-graded gravel',
  GP: 'Poorly graded gravel',
  GM: 'Silty gravel',
  GC: 'Clayey gravel',
  'GC-GM': 'Silty, clayey gravel',
  'GW-GM': 'Well-graded gravel with silt',
  'GW-GC': 'Well-graded gravel with clay',
  'GP-GM': 'Poorly graded gravel with silt',
  'GP-GC': 'Poorly graded gravel with clay',
  SW: 'Well-graded sand',
  SP: 'Poorly graded sand',
  SM: 'Silty sand',
  SC: 'Clayey sand',
  'SC-SM': 'Silty, clayey sand',
  'SW-SM': 'Well-graded sand with silt',
  'SW-SC': 'Well-graded sand with clay',
  'SP-SM': 'Poorly graded sand with silt',
  'SP-SC': 'Poorly graded sand with clay',
  CL: 'Lean clay',
  CH: 'Fat clay',
  ML: 'Silt',
  MH: 'Elastic silt',
  'CL-ML': 'Silty clay'
}

/**
 * Combined ASTM D2487 mineral-soil USCS classifier.
 * Returns INCOMPLETE rather than guessing when required gradation or plasticity tests are missing.
 */
export function classifyUscs(input: UscsInput): UscsOutput {
  const { pctPassing475, pctPassing075, cu, cc, ll, pi, nonPlastic } = input
  if (pctPassing075 == null) {
    return {
      status: 'INCOMPLETE',
      symbol: null,
      groupName: 'Pending sieve gradation',
      notes: 'Sieve analysis including 0.075 mm (#200) sieve is required.'
    }
  }

  const hasAtterberg = nonPlastic === true || (ll != null && pi != null && nonPlastic === false)
  const aLine = ll != null ? 0.73 * (ll - 20) : 0
  const isClMl = nonPlastic === false && ll != null && pi != null && pi >= 4 && pi <= 7 && pi >= aLine && ll < 50
  const isClayey = nonPlastic === false && ll != null && pi != null && pi > 7 && pi >= aLine

  // Fine-grained soils (>= 50% passing 0.075 mm)
  if (pctPassing075 >= 50) {
    if (nonPlastic === true) {
      return {
        status: 'CLASSIFIED',
        symbol: 'ML',
        groupName: 'Silt (non-plastic)',
        notes: 'Fine-grained soil (>= 50% passing 0.075 mm) reported as Non-Plastic.'
      }
    }
    if (ll == null || pi == null) {
      return {
        status: 'INCOMPLETE',
        symbol: null,
        groupName: 'Pending Atterberg limits',
        notes: 'Atterberg limits (LL and PI) are required for fine-grained soil classification.'
      }
    }
    let sym: string
    if (isClMl) sym = 'CL-ML'
    else if (ll >= 50) sym = pi >= aLine ? 'CH' : 'MH'
    else sym = isClayey ? 'CL' : 'ML'
    return {
      status: 'CLASSIFIED',
      symbol: sym,
      groupName: GROUP_NAMES[sym] ?? sym,
      notes: 'ASTM D2487 mineral soil classification from Sieve Analysis + Atterberg Limits.'
    }
  }

  // Coarse-grained soils (< 50% passing 0.075 mm)
  if (pctPassing475 == null) {
    return {
      status: 'INCOMPLETE',
      symbol: null,
      groupName: 'Pending 4.75 mm sieve',
      notes: '4.75 mm (#4) sieve percentage passing is required to separate gravel and sand fractions.'
    }
  }

  const pctGravel = 100 - pctPassing475
  const pctSand = pctPassing475 - pctPassing075
  const isGravel = pctGravel > pctSand
  const prefix = isGravel ? 'G' : 'S'

  const wellGraded = (): boolean | null => {
    if (cu == null || cc == null) return null
    return isGravel ? cu >= 4 && cc >= 1 && cc <= 3 : cu >= 6 && cc >= 1 && cc <= 3
  }

  if (pctPassing075 < 5) {
    const wg = wellGraded()
    if (wg == null) {
      return {
        status: 'INCOMPLETE',
        symbol: null,
        groupName: 'Pending Cu / Cc',
        notes: 'D10, D30 and D60 (Cu and Cc) are required to classify clean coarse-grained soil (< 5% fines).'
      }
    }
    const sym = `${prefix}${wg ? 'W' : 'P'}`
    return {
      status: 'CLASSIFIED',
      symbol: sym,
      groupName: GROUP_NAMES[sym] ?? sym,
      notes: `Clean ${isGravel ? 'gravel' : 'sand'} (< 5% fines).`
    }
  }

  if (pctPassing075 > 12) {
    if (!hasAtterberg) {
      return {
        status: 'INCOMPLETE',
        symbol: null,
        groupName: 'Pending Atterberg limits',
        notes: 'Atterberg limits are required to classify coarse soil with > 12% fines.'
      }
    }
    const sym = isClMl ? `${prefix}C-${prefix}M` : `${prefix}${isClayey ? 'C' : 'M'}`
    return {
      status: 'CLASSIFIED',
      symbol: sym,
      groupName: GROUP_NAMES[sym] ?? sym,
      notes: `${isGravel ? 'Gravel' : 'Sand'} with > 12% fines.`
    }
  }

  // Borderline coarse soils (5% to 12% fines) require both gradation (Cu/Cc) and plasticity
  const wg = wellGraded()
  if (wg == null || !hasAtterberg) {
    return {
      status: 'INCOMPLETE',
      symbol: null,
      groupName: 'Pending gradation & Atterberg limits',
      notes: 'Borderline coarse soil (5–12% fines) requires both Cu/Cc and Atterberg limits.'
    }
  }
  const first = `${prefix}${wg ? 'W' : 'P'}`
  const second = `${prefix}${isClayey || isClMl ? 'C' : 'M'}`
  const sym = `${first}-${second}`
  return {
    status: 'CLASSIFIED',
    symbol: sym,
    groupName: GROUP_NAMES[sym] ?? sym,
    notes: `${isGravel ? 'Gravel' : 'Sand'} with 5–12% fines (dual symbol).`
  }
}
