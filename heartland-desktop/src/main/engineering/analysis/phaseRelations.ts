const WATER_DENSITY_MG_M3 = 1.0

function roundVal(n: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round((n + Number.EPSILON) * f) / f
}

export interface PhaseRelationsInput {
  moisturePct: number | null
  bulkDensityMgM3: number | null
  dryDensityMgM3: number | null
  specificGravityGs: number | null
}

export interface PhaseRelationsOutput {
  bulkDensityMgM3: number | null
  dryDensityMgM3: number | null
  voidRatio: number | null
  porosityPct: number | null
  degreeOfSaturationPct: number | null
  status: 'COMPLETE' | 'PARTIAL' | 'INCONSISTENT'
  missingInputs: string[]
  warnings: string[]
}

/**
 * Computes soil mass-volume phase relationships deterministically without ever
 * assuming missing specific gravity (Gs) or density values.
 */
export function computeSoilPhaseRelations(input: PhaseRelationsInput): PhaseRelationsOutput {
  const missingInputs: string[] = []
  const warnings: string[] = []

  const w = input.moisturePct != null && Number.isFinite(input.moisturePct) ? input.moisturePct : null
  const gs = input.specificGravityGs != null && Number.isFinite(input.specificGravityGs) ? input.specificGravityGs : null
  let rhoB = input.bulkDensityMgM3 != null && Number.isFinite(input.bulkDensityMgM3) ? input.bulkDensityMgM3 : null
  let rhoD = input.dryDensityMgM3 != null && Number.isFinite(input.dryDensityMgM3) ? input.dryDensityMgM3 : null

  if (w == null) missingInputs.push('Natural moisture content (w%)')
  if (gs == null) missingInputs.push('Specific gravity (Gs)')

  if (w != null && w < 0) {
    warnings.push(`Invalid negative moisture content (${w}%).`)
  }
  if (gs != null && gs <= 0) {
    warnings.push(`Invalid non-positive Specific Gravity (Gs = ${gs}).`)
  }

  if (rhoD == null && rhoB != null && w != null && w >= 0) {
    rhoD = roundVal(rhoB / (1 + w / 100), 4)
  } else if (rhoB == null && rhoD != null && w != null && w >= 0) {
    rhoB = roundVal(rhoD * (1 + w / 100), 4)
  }

  if (rhoD == null && rhoB == null) {
    missingInputs.push('In-situ or undisturbed specimen density (bulk or dry density)')
  } else if (rhoD == null && w == null) {
    missingInputs.push('Natural moisture content (required to convert bulk density to dry density)')
  }

  let voidRatio: number | null = null
  let porosityPct: number | null = null
  let degreeOfSaturationPct: number | null = null
  let inconsistent = false

  if (gs != null && gs > 0 && rhoD != null && rhoD > 0) {
    const rawE = (gs * WATER_DENSITY_MG_M3) / rhoD - 1
    if (rawE <= 0) {
      inconsistent = true
      warnings.push(
        `Calculated void ratio is non-positive (e = ${roundVal(rawE, 3)}): dry density (${roundVal(rhoD, 3)} Mg/m³) exceeds or equals solid particle density (${roundVal(gs, 3)} Mg/m³).`
      )
    } else {
      voidRatio = roundVal(rawE, 3)
      porosityPct = roundVal((rawE / (1 + rawE)) * 100, 1)

      if (w != null && w >= 0) {
        const rawSr = ((w / 100) * gs * 100) / rawE
        degreeOfSaturationPct = roundVal(rawSr, 1)
        if (rawSr > 102) {
          inconsistent = true
          warnings.push(
            `Calculated degree of saturation (${degreeOfSaturationPct}%) exceeds 100%; verify that moisture content, density, and Gs represent the same soil state.`
          )
        }
      }
    }
  }

  const status: PhaseRelationsOutput['status'] = inconsistent
    ? 'INCONSISTENT'
    : voidRatio != null && porosityPct != null && degreeOfSaturationPct != null
      ? 'COMPLETE'
      : 'PARTIAL'

  return {
    bulkDensityMgM3: rhoB != null ? roundVal(rhoB, 3) : null,
    dryDensityMgM3: rhoD != null ? roundVal(rhoD, 3) : null,
    voidRatio,
    porosityPct,
    degreeOfSaturationPct,
    status,
    missingInputs,
    warnings
  }
}
