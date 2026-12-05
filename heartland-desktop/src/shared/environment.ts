export const ENV_MONITOR_TYPES = ['ROOM_TEMP_HUMIDITY', 'CURING_TANK'] as const
export type EnvMonitorType = (typeof ENV_MONITOR_TYPES)[number]

export const ENV_MONITOR_LABELS: Record<EnvMonitorType, string> = {
  ROOM_TEMP_HUMIDITY: 'Laboratory Room (Temp & Humidity)',
  CURING_TANK: 'Curing Tanks (Water Temperature)'
}

export const ENV_DOC_META = {
  docNo: 'HEL/F/20a',
  curingTankDocNo: 'HEL/F/20b',
  secondaryDocNo: 'HEL/F/03 a',
  issueNo: '3',
  revNo: '2',
  effectiveDate: '2025-05-01',
  revisionDate: '2027-04-30',
  defaultTempMinC: 18,
  defaultTempMaxC: 30,
  defaultHumidityMinPct: 40,
  defaultHumidityMaxPct: 85,
  defaultCuringTempMinC: 18,
  defaultCuringTempMaxC: 22
} as const

export const ENV_SHEET_STATUSES = ['OPEN', 'REVIEWED', 'APPROVED'] as const
export type EnvSheetStatus = (typeof ENV_SHEET_STATUSES)[number]

export const ENV_STATUS_LABELS: Record<EnvSheetStatus, string> = {
  OPEN: 'Open (Recording)',
  REVIEWED: 'Reviewed (QM)',
  APPROVED: 'Approved (TM)'
}

export interface EnvMonitoringSheetRecord {
  id: number
  year_month: string
  location_name: string
  monitor_type: EnvMonitorType
  equipment_code: string | null
  doc_no: string
  issue_no: string
  rev_no: string
  effective_date: string | null
  revision_date: string | null
  temp_min_c: number
  temp_max_c: number
  humidity_min_pct: number
  humidity_max_pct: number
  acceptance_remarks: string
  status: EnvSheetStatus
  reviewed_by: number | null
  reviewed_by_name: string | null
  reviewed_at: string | null
  approved_by: number | null
  approved_by_name: string | null
  approved_at: string | null
  created_by: number | null
  created_at: string
  updated_at: string
  reading_count?: number
  out_of_range_count?: number
}

export interface EnvMonitoringReadingRecord {
  id: number
  sheet_id: number
  reading_date: string
  temp_0900: number | null
  humidity_0900: number | null
  temp_1530: number | null
  humidity_1530: number | null
  min_temp: number | null
  min_humidity: number | null
  max_temp: number | null
  max_humidity: number | null
  remarks: string | null
  recorded_by: number | null
  recorded_by_username: string | null
  updated_at: string
}

export interface EnvColumnStats {
  count: number
  average: number | null
  stDev: number | null
  min: number | null
  max: number | null
}

export interface EnvSheetStats {
  daysTotal: number
  outOfRangeDays: number
  temp0900: EnvColumnStats
  humidity0900: EnvColumnStats
  temp1530: EnvColumnStats
  humidity1530: EnvColumnStats
  minTemp: EnvColumnStats
  minHumidity: EnvColumnStats
  maxTemp: EnvColumnStats
  maxHumidity: EnvColumnStats
}

export interface EnvSheetDetail {
  sheet: EnvMonitoringSheetRecord
  readings: EnvMonitoringReadingRecord[]
  stats: EnvSheetStats
}
