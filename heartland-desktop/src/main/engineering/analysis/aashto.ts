import type { AashtoClassificationResult } from '@shared/engineeringAnalysis'

export interface AashtoInput {
  pctPassing2000: number | null
  pctPassing0425: number | null
  pctPassing0075: number | null
  ll: number | null
  pi: number | null
  nonPlastic: boolean | null
}

const SUBGRADE_RATINGS: Record<string, string> = {
  'A-1-a': 'Excellent to Good (stone fragments, gravel & sand)',
  'A-1-b': 'Excellent to Good (stone fragments, gravel & sand)',
  'A-3': 'Excellent to Good (fine sand)',
  'A-2-4': 'Excellent to Good (silty or clayey gravel & sand)',
  'A-2-5': 'Excellent to Good (silty or clayey gravel & sand)',
  'A-2-6': 'Excellent to Good (silty or clayey gravel & sand)',
  'A-2-7': 'Excellent to Good (silty or clayey gravel & sand)',
  'A-4': 'Fair to Poor (silty soils)',
  'A-5': 'Fair to Poor (silty soils)',
  'A-6': 'Fair to Poor (clayey soils)',
  'A-7-5': 'Fair to Poor (elastic clayey soils)',
  'A-7-6': 'Fair to Poor (high-plasticity clayey soils)'
}

function incomplete(notes: string): AashtoClassificationResult {
  return {
    status: 'INCOMPLETE',
    group: null,
    groupIndex: null,
    fullSymbol: null,
    subgradeRating: 'Pending required test inputs',
    standardReference: 'AASHTO M 145 / ASTM D3282',
    notes
  }
}

function classified(group: string, gi: number, notes: string): AashtoClassificationResult {
  const cleanGi = Math.max(0, Math.round(gi))
  return {
    status: 'CLASSIFIED',
    group,
    groupIndex: cleanGi,
    fullSymbol: `${group} (${cleanGi})`,
    subgradeRating: SUBGRADE_RATINGS[group] ?? 'Fair to Poor',
    standardReference: 'AASHTO M 145 / ASTM D3282',
    notes
  }
}

/**
 * Deterministic AASHTO M 145 / ASTM D3282 soil classification engine.
 * Evaluates groups strictly left-to-right and returns INCOMPLETE whenever
 * required sieve fractions (e.g. 0.075 mm or 0.425 mm) or Atterberg limits are missing.
 */
export function classifyAashto(input: AashtoInput): AashtoClassificationResult {
  const { pctPassing2000, pctPassing0425, pctPassing0075, ll, pi, nonPlastic } = input

  if (pctPassing0075 == null || !Number.isFinite(pctPassing0075)) {
    return incomplete('Sieve analysis including 0.075 mm (#200) sieve passing is required.')
  }

  const isNp = nonPlastic === true
  const hasAtterberg = isNp || (ll != null && pi != null && Number.isFinite(ll) && Number.isFinite(pi))
  const f200 = pctPassing0075
  const effLl = isNp ? 0 : ll
  const effPi = isNp ? 0 : pi

  // Silt-Clay Materials (> 35% passing 0.075 mm)
  if (f200 > 35) {
    if (!hasAtterberg || effLl == null || effPi == null) {
      return incomplete('Atterberg limits (LL and PI, or Non-Plastic) are required for silt-clay soils (> 35% passing 0.075 mm).')
    }
    const gi = isNp ? 0 : Math.max(0, Math.round((f200 - 35) * (0.2 + 0.005 * (effLl - 40)) + 0.01 * (f200 - 15) * (effPi - 10)))

    if (effPi <= 10) {
      return effLl <= 40
        ? classified('A-4', gi, 'Silt-clay soil (> 35% passing #200) with LL <= 40 and PI <= 10.')
        : classified('A-5', gi, 'Silt-clay soil (> 35% passing #200) with LL > 40 and PI <= 10.')
    }
    if (effLl <= 40) {
      return classified('A-6', gi, 'Clayey silt-clay soil (> 35% passing #200) with LL <= 40 and PI >= 11.')
    }
    const subgroup = effPi <= effLl - 30 ? 'A-7-5' : 'A-7-6'
    return classified(
      subgroup,
      gi,
      subgroup === 'A-7-5'
        ? 'High-plasticity clayey soil (LL > 40, PI >= 11, PI <= LL - 30).'
        : 'High-plasticity clayey soil (LL > 40, PI >= 11, PI > LL - 30).'
    )
  }

  // Granular Materials (<= 35% passing 0.075 mm)
  if (f200 <= 25 && pctPassing0425 == null) {
    return incomplete('0.425 mm (#40) sieve percentage passing is required to evaluate A-1 / A-3 granular groups.')
  }

  // Check A-1-a (requires 2.00 mm, 0.425 mm, 0.075 mm and plasticity)
  if (f200 <= 15 && pctPassing0425 != null && pctPassing0425 <= 30) {
    if (pctPassing2000 == null) {
      // Cannot distinguish A-1-a from A-1-b cleanly without 2.00 mm sieve if PI <= 6
      if (hasAtterberg && effPi != null && effPi <= 6) {
        return classified(
          'A-1-b',
          0,
          '2.00 mm (#10) sieve not present in gradation; classified as A-1-b conservatively based on 0.425 mm <= 50%, #200 <= 25%, PI <= 6.'
        )
      }
    } else if (pctPassing2000 <= 50 && hasAtterberg && effPi != null && effPi <= 6) {
      return classified('A-1-a', 0, 'Well-graded stone fragments/gravel & sand meeting A-1-a sieve and PI <= 6 limits.')
    }
  }

  // Check A-1-b
  if (f200 <= 25 && pctPassing0425 != null && pctPassing0425 <= 50) {
    if (!hasAtterberg || effPi == null) {
      return incomplete('Atterberg limits (or Non-Plastic) are required to verify PI <= 6 for A-1-b.')
    }
    if (effPi <= 6) {
      return classified('A-1-b', 0, 'Coarse sand/gravel mixture meeting A-1-b limits (#40 <= 50%, #200 <= 25%, PI <= 6).')
    }
  }

  // Check A-3
  if (f200 <= 10 && pctPassing0425 != null && pctPassing0425 >= 51) {
    if (!hasAtterberg || effPi == null) {
      return incomplete('Atterberg limits (Non-Plastic status) are required to verify A-3 fine sand.')
    }
    if (isNp || effPi === 0) {
      return classified('A-3', 0, 'Non-plastic fine sand meeting A-3 limits (#40 >= 51%, #200 <= 10%, NP).')
    }
  }

  // Remaining Granular Materials fall into A-2 subgroups (<= 35% passing 0.075 mm)
  if (!hasAtterberg || effLl == null || effPi == null) {
    return incomplete('Atterberg limits (LL and PI, or Non-Plastic) are required to classify A-2 granular soil.')
  }

  if (effPi <= 10) {
    return effLl <= 40
      ? classified('A-2-4', 0, 'Granular silty/clayey soil (<= 35% passing #200) with LL <= 40 and PI <= 10.')
      : classified('A-2-5', 0, 'Granular micaceous/silty soil (<= 35% passing #200) with LL > 40 and PI <= 10.')
  }

  const giA2 = Math.max(0, Math.round(0.01 * (f200 - 15) * (effPi - 10)))
  return effLl <= 40
    ? classified('A-2-6', giA2, 'Clayey gravel/sand (<= 35% passing #200) with LL <= 40 and PI >= 11.')
    : classified('A-2-7', giA2, 'High-plasticity clayey gravel/sand (<= 35% passing #200) with LL > 40 and PI >= 11.')
}
