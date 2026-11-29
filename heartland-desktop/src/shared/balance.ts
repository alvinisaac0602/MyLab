export const BALANCE_DOC_META = {
  docNo: 'HEL/F/15 C',
  secondaryDocNo: 'HEL/F/03 a',
  issueNo: '2',
  revNo: '1',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30'
} as const

export const BALANCE_MASS_SLOTS = [50, 100, 200, 2000, 5000] as const
export type BalanceMassSlot = (typeof BALANCE_MASS_SLOTS)[number]

export const BALANCE_SHEET_STATUSES = ['OPEN', 'REVIEWED', 'APPROVED'] as const
export type BalanceSheetStatus = (typeof BALANCE_SHEET_STATUSES)[number]

export const BALANCE_STATUS_LABELS: Record<BalanceSheetStatus, string> = {
  OPEN: 'Open (Recording)',
  REVIEWED: 'Prepared / Reviewed',
  APPROVED: 'Approved (Locked)'
}

export type BalancePointStatus = 'OK' | 'WARNING_2S' | 'ALARM_3S'

export type BalanceRuleCode = 'RULE_3S' | 'RULE_2S_CONSEC' | 'RULE_11_SAME_SIDE'

export interface BalanceRuleViolation {
  ruleCode: BalanceRuleCode
  ruleTitle: string
  readingDate: string
  detail: string
  severity: 'WARNING' | 'ALARM'
}

export interface BalanceVerificationSheetRecord {
  id: number
  balance_name: string
  equipment_code: string | null
  calibration_mass_g: number
  year_month: string
  unit: string
  active_masses: number[]
  nominal_total_g: number
  doc_no: string
  issue_no: string
  rev_no: string
  effective_date: string | null
  revision_date: string | null
  status: BalanceSheetStatus
  prepared_by: number | null
  prepared_by_name: string | null
  prepared_at: string | null
  approved_by: number | null
  approved_by_name: string | null
  approved_at: string | null
  remarks: string
  created_by: number | null
  created_at: string
  updated_at: string
  reading_count?: number
  average_g?: number | null
  std_dev_g?: number | null
  violation_count?: number
}

export interface BalanceVerificationReadingRecord {
  id: number
  sheet_id: number
  reading_date: string
  reading_time: string | null
  temp_c: number | null
  initial_reading: number
  mass_50: number | null
  mass_100: number | null
  mass_200: number | null
  mass_2000: number | null
  mass_5000: number | null
  total_g: number | null
  remarks: string | null
  recorded_by: number | null
  recorded_by_username: string | null
  updated_at: string
  point_status?: BalancePointStatus
}

export interface BalanceControlStats {
  count: number
  average: number | null
  stdDev: number | null
  twoSigma: number | null
  threeSigma: number | null
  warningLow: number | null
  warningHigh: number | null
  alarmLow: number | null
  alarmHigh: number | null
  violations: BalanceRuleViolation[]
}

export interface BalanceSheetDetail {
  sheet: BalanceVerificationSheetRecord
  readings: BalanceVerificationReadingRecord[]
  stats: BalanceControlStats
}
