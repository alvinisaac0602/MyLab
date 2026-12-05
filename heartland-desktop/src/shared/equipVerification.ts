export const EQUIP_VERIF_DOC_META = {
  docNo: 'HEL/F/15d',
  secondaryDocNo: 'HEL/F/03 a',
  issueNo: '2',
  revNo: '1',
  effectiveDate: '2023-05-01',
  revisionDate: '2025-04-30'
} as const

export const EQUIP_VERIF_APPARATUS_TYPES = [
  'LINEAR_SHRINKAGE_MOULD',
  'MDD_MOULD',
  'CBR_MOULD',
  'SAND_SSD_MOLD',
  'RAMMER_2_5KG',
  'RAMMER_4_5KG',
  'FLAKINESS_INDEX',
  'ACV_MOULD_PLUNGER'
] as const
export type EquipVerifApparatusType = (typeof EQUIP_VERIF_APPARATUS_TYPES)[number]

export const EQUIP_VERIF_APPARATUS_LABELS: Record<EquipVerifApparatusType, string> = {
  LINEAR_SHRINKAGE_MOULD: 'Linear Shrinkage Mould',
  MDD_MOULD: 'MDD Compaction Mould',
  CBR_MOULD: 'CBR Mould',
  SAND_SSD_MOLD: 'Sand SSD Mold & Tamper',
  RAMMER_2_5KG: '2.5 kg MDD Rammer',
  RAMMER_4_5KG: '4.5 kg MDD Rammer',
  FLAKINESS_INDEX: 'Flakiness Index Gauge',
  ACV_MOULD_PLUNGER: 'ACV Mould & Plunger'
}

export const EQUIP_VERIF_SHEET_STATUSES = ['OPEN', 'APPROVED'] as const
export type EquipVerifSheetStatus = (typeof EQUIP_VERIF_SHEET_STATUSES)[number]

export const EQUIP_VERIF_ITEM_COMPLIANCE = ['PASS', 'OUT_OF_TOLERANCE', 'PENDING'] as const
export type EquipVerifItemCompliance = (typeof EQUIP_VERIF_ITEM_COMPLIANCE)[number]

export interface EquipVerifTemplateComponent {
  component_name: string
  unit: string
  recommended_spec: string
  min_limit: number | null
  max_limit: number | null
  secondary_recommended?: string | null
  secondary_min?: number | null
  secondary_max?: number | null
}

export const EQUIP_VERIF_TEMPLATES: Record<EquipVerifApparatusType, EquipVerifTemplateComponent[]> = {
  LINEAR_SHRINKAGE_MOULD: [
    { component_name: 'Length, L', unit: 'mm', recommended_spec: '140 ± 1.0', min_limit: 139, max_limit: 141 },
    { component_name: 'Wall Thickness, T', unit: 'mm', recommended_spec: '3.0', min_limit: 2.5, max_limit: 3.5 },
    { component_name: 'Radius, R', unit: 'mm', recommended_spec: '12.5 ± 0.5', min_limit: 12, max_limit: 13 },
    { component_name: 'Height, H', unit: 'mm', recommended_spec: '20.0', min_limit: 19, max_limit: 21 }
  ],
  MDD_MOULD: [
    { component_name: 'Collar Diameter', unit: 'mm', recommended_spec: '152 ± 0.5', min_limit: 151.5, max_limit: 152.5 },
    { component_name: 'Collar Height', unit: 'mm', recommended_spec: '50.0', min_limit: 49, max_limit: 51 },
    { component_name: 'Mould Diameter', unit: 'mm', recommended_spec: '152 ± 0.5', min_limit: 151.5, max_limit: 152.5 },
    { component_name: 'Mould Height', unit: 'mm', recommended_spec: '127 ± 1', min_limit: 126, max_limit: 128 },
    { component_name: 'Radius, R', unit: 'mm', recommended_spec: '5.0', min_limit: 4.5, max_limit: 5.5 },
    { component_name: 'Base Thickness', unit: 'mm', recommended_spec: '10.0', min_limit: 9, max_limit: 11 }
  ],
  CBR_MOULD: [
    { component_name: 'Collar Diameter', unit: 'mm', recommended_spec: '152 ± 0.5', min_limit: 151.5, max_limit: 152.5 },
    { component_name: 'Collar Height', unit: 'mm', recommended_spec: '50.0', min_limit: 49, max_limit: 51 },
    { component_name: 'Mould Diameter', unit: 'mm', recommended_spec: '152 ± 0.5', min_limit: 151.5, max_limit: 152.5 },
    { component_name: 'Mould Height', unit: 'mm', recommended_spec: '127 ± 1', min_limit: 126, max_limit: 128 },
    { component_name: 'Mould Wall Thickness', unit: 'mm', recommended_spec: '5.0', min_limit: 4.5, max_limit: 5.5 },
    { component_name: 'Base Thickness', unit: 'mm', recommended_spec: '10.0', min_limit: 9, max_limit: 11 }
  ],
  SAND_SSD_MOLD: [
    { component_name: 'Cone Top Internal Diameter, A', unit: 'mm', recommended_spec: '40 ± 3', min_limit: 37, max_limit: 43 },
    { component_name: 'Cone Bottom Internal Diameter, B', unit: 'mm', recommended_spec: '90 ± 3', min_limit: 87, max_limit: 93 },
    { component_name: 'Cone Height, C', unit: 'mm', recommended_spec: '75 ± 3', min_limit: 72, max_limit: 78 },
    { component_name: 'Metal Wall Thickness', unit: 'mm', recommended_spec: '0.8', min_limit: 0.7, max_limit: 0.9 },
    { component_name: 'Tamper Weight', unit: 'g', recommended_spec: '340 ± 15', min_limit: 325, max_limit: 355 },
    { component_name: 'Diameter of Tamper', unit: 'mm', recommended_spec: '25 ± 3', min_limit: 22, max_limit: 28 }
  ],
  RAMMER_2_5KG: [
    { component_name: 'Guide Height', unit: 'mm', recommended_spec: '350.0', min_limit: 345, max_limit: 355 },
    { component_name: 'Guide Diameter', unit: 'mm', recommended_spec: '52.0', min_limit: 51, max_limit: 53 },
    { component_name: 'Guide Wall Thickness', unit: 'mm', recommended_spec: '3.0', min_limit: 2.5, max_limit: 3.5 },
    { component_name: 'Rammer Weight', unit: 'kg', recommended_spec: '2.5kg ± 25g', min_limit: 2.475, max_limit: 2.525 },
    { component_name: 'Height of Rammer Rod', unit: 'mm', recommended_spec: '330.0', min_limit: 325, max_limit: 335 },
    { component_name: 'Rammer Base Diameter', unit: 'mm', recommended_spec: '50 ± 0.5', min_limit: 49.5, max_limit: 50.5 },
    { component_name: 'Rammer Base Height', unit: 'mm', recommended_spec: '48.0', min_limit: 47, max_limit: 49 }
  ],
  RAMMER_4_5KG: [
    { component_name: 'Guide Height', unit: 'mm', recommended_spec: '580.0', min_limit: 575, max_limit: 585 },
    { component_name: 'Guide Diameter', unit: 'mm', recommended_spec: '52.0', min_limit: 51, max_limit: 53 },
    { component_name: 'Guide Wall Thickness', unit: 'mm', recommended_spec: '3.0', min_limit: 2.5, max_limit: 3.5 },
    { component_name: 'Rammer Weight', unit: 'kg', recommended_spec: '4.5kg ± 50g', min_limit: 4.45, max_limit: 4.55 },
    { component_name: 'Height of Rammer Rod', unit: 'mm', recommended_spec: '510.0', min_limit: 505, max_limit: 515 },
    { component_name: 'Rammer Base Diameter', unit: 'mm', recommended_spec: '50 ± 0.5', min_limit: 49.5, max_limit: 50.5 },
    { component_name: 'Rammer Base Height', unit: 'mm', recommended_spec: '128.0', min_limit: 126, max_limit: 130 }
  ],
  FLAKINESS_INDEX: [
    { component_name: 'Gauge 63.0 to 50.0', unit: 'mm', recommended_spec: '100.0', min_limit: 99, max_limit: 101, secondary_recommended: '33.9', secondary_min: 33.4, secondary_max: 34.4 },
    { component_name: 'Gauge 50.0 to 37.5', unit: 'mm', recommended_spec: '90.0', min_limit: 89, max_limit: 91, secondary_recommended: '26.3', secondary_min: 25.8, secondary_max: 26.8 },
    { component_name: 'Gauge 37.5 to 28.0', unit: 'mm', recommended_spec: '80.0', min_limit: 79, max_limit: 81, secondary_recommended: '19.7', secondary_min: 19.2, secondary_max: 20.2 },
    { component_name: 'Gauge 28.0 to 20', unit: 'mm', recommended_spec: '60.0', min_limit: 59, max_limit: 61, secondary_recommended: '14.4', secondary_min: 13.9, secondary_max: 14.9 },
    { component_name: 'Gauge 20.0 to 14.0', unit: 'mm', recommended_spec: '50.0', min_limit: 49, max_limit: 51, secondary_recommended: '10.2', secondary_min: 9.7, secondary_max: 10.7 },
    { component_name: 'Gauge 14.0 to 10.0', unit: 'mm', recommended_spec: '40.0', min_limit: 39, max_limit: 41, secondary_recommended: '7.2', secondary_min: 6.7, secondary_max: 7.7 },
    { component_name: 'Gauge 10.0 to 6.3', unit: 'mm', recommended_spec: '30.0', min_limit: 29, max_limit: 31, secondary_recommended: '4.9', secondary_min: 4.4, secondary_max: 5.4 }
  ],
  ACV_MOULD_PLUNGER: [
    { component_name: 'Cylinder Internal Diameter, A', unit: 'mm', recommended_spec: '154 ± 0.5', min_limit: 153.5, max_limit: 154.5 },
    { component_name: 'Cylinder External Diameter, B', unit: 'mm', recommended_spec: '125 to 140', min_limit: 125, max_limit: 140 },
    { component_name: 'Cylinder Minimum Wall Thickness, C', unit: 'mm', recommended_spec: '16.0', min_limit: 15.5, max_limit: 16.5 },
    { component_name: 'Plunger Diameter of Piston, D', unit: 'mm', recommended_spec: '152 ± 0.5', min_limit: 151.5, max_limit: 152.5 },
    { component_name: 'Plunger Diameter of Stem, E', unit: 'mm', recommended_spec: '>95 to ≤ D', min_limit: 95, max_limit: 152 },
    { component_name: 'Plunger Overall Length Piston + Stem, F', unit: 'mm', recommended_spec: '100 to 115', min_limit: 100, max_limit: 115 },
    { component_name: 'Plunger Minimum Depth of Piston, G', unit: 'mm', recommended_spec: 'Not less than 25', min_limit: 25, max_limit: null },
    { component_name: 'Plunger Diameter of Hole, H', unit: 'mm', recommended_spec: '20 ± 0.1', min_limit: 19.9, max_limit: 20.1 },
    { component_name: 'Baseplate Minimum Thickness, I', unit: 'mm', recommended_spec: '10.0', min_limit: 9.5, max_limit: 10.5 },
    { component_name: 'Baseplate Length of Each Side of Square, J', unit: 'mm', recommended_spec: '200 to 230', min_limit: 200, max_limit: 230 }
  ]
}

export const MDD_MOULD_1L_TEMPLATE: EquipVerifTemplateComponent[] = [
  { component_name: 'Collar Diameter', unit: 'mm', recommended_spec: '105 ± 0.5', min_limit: 104.5, max_limit: 105.5 },
  { component_name: 'Collar Height', unit: 'mm', recommended_spec: '50.0', min_limit: 49, max_limit: 51 },
  { component_name: 'Mould Diameter', unit: 'mm', recommended_spec: '105 ± 0.5', min_limit: 104.5, max_limit: 105.5 },
  { component_name: 'Mould Height', unit: 'mm', recommended_spec: '115 ± 1', min_limit: 114, max_limit: 116 },
  { component_name: 'Radius, R', unit: 'mm', recommended_spec: '4.5', min_limit: 4.0, max_limit: 5.0 },
  { component_name: 'Base Thickness', unit: 'mm', recommended_spec: '10.0', min_limit: 9, max_limit: 11 }
]

export function computeMouldVolumeCm3(diameterMm: number | null, heightMm: number | null): number | null {
  if (
    diameterMm == null ||
    heightMm == null ||
    !Number.isFinite(diameterMm) ||
    !Number.isFinite(heightMm) ||
    diameterMm <= 0 ||
    heightMm <= 0
  ) {
    return null
  }
  return Number(((Math.PI * diameterMm * diameterMm * heightMm) / 4000).toFixed(1))
}

export interface EquipVerifSheetRecord {
  id: number
  apparatus_type: EquipVerifApparatusType
  sheet_group: string
  equipment_code: string
  mould_label: string
  mould_weight_g: number | null
  mould_volume_cm3: number | null
  verification_date: string
  verified_by_name: string | null
  doc_no: string
  issue_no: string
  rev_no: string
  effective_date: string | null
  revision_date: string | null
  status: EquipVerifSheetStatus
  remarks: string
  approved_by: number | null
  approved_by_name: string | null
  approved_at: string | null
  approved_by_signature?: string | null
  approved_by_stamp?: string | null
  laboratory_stamp?: string | null
  created_by: number | null
  created_at: string
  updated_at: string
  total_items?: number
  measured_items?: number
  pass_count?: number
  fail_count?: number
  pending_count?: number
}

export interface VerifiedMouldOption {
  id: number
  apparatusType: 'MDD_MOULD' | 'CBR_MOULD'
  equipmentCode: string
  mouldLabel: string
  mouldWeightG: number | null
  mouldVolumeCm3: number | null
  status: EquipVerifSheetStatus
  verificationDate: string
}

export interface EquipVerifItemRecord {
  id: number
  sheet_id: number
  sort_order: number
  component_name: string
  unit: string
  measured_value: number | null
  recommended_spec: string
  min_limit: number | null
  max_limit: number | null
  secondary_measured: number | null
  secondary_recommended: string | null
  secondary_min: number | null
  secondary_max: number | null
  remarks: string | null
  updated_by: number | null
  updated_at: string
  compliance?: EquipVerifItemCompliance
}

export interface EquipVerifSheetDetail {
  sheet: EquipVerifSheetRecord
  items: EquipVerifItemRecord[]
}
