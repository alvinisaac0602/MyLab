import type { Db } from './database'
import {
  EQUIP_VERIF_TEMPLATES,
  MDD_MOULD_1L_TEMPLATE,
  type EquipVerifApparatusType
} from '@shared/equipVerification'

export interface EquipVerifSeedItem {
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
}

export interface EquipVerifSeedSheet {
  apparatus_type: EquipVerifApparatusType
  sheet_group: string
  equipment_code: string
  verification_date: string
  verified_by_name: string
  items: EquipVerifSeedItem[]
}

export const HEL_F_15D_SEED_SHEETS: readonly EquipVerifSeedSheet[] = [
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_001-003",
    "equipment_code": "HEL/LAB/LSM/001",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 140.0,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 13.0,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 14.5,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_001-003",
    "equipment_code": "HEL/LAB/LSM/002",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 142.5,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 13.0,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 15.0,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_001-003",
    "equipment_code": "HEL/LAB/LSM/003",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 142.0,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 13.0,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 15.0,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_004-006",
    "equipment_code": "HEL/LAB/LSM/004",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 142.0,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 13.0,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 15.0,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_004-006",
    "equipment_code": "HEL/LAB/LSM/005",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 141.0,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 12.75,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 14.0,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_004-006",
    "equipment_code": "HEL/LAB/LSM/006",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_007-009",
    "equipment_code": "HEL/LAB/LSM/007",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 139.6,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.4,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 12.5,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 14.5,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_007-009",
    "equipment_code": "HEL/LAB/LSM/008",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 140.0,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 12.5,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 14.5,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "LINEAR_SHRINKAGE_MOULD",
    "sheet_group": "LINEAR SHRINKAGE MOULD_007-009",
    "equipment_code": "HEL/LAB/LSM/009",
    "verification_date": "2025-05-01",
    "verified_by_name": "MD",
    "items": [
      {
        "component_name": "Length, L",
        "unit": "mm",
        "measured_value": 140.0,
        "recommended_spec": "140 ± 1.0",
        "min_limit": 139.0,
        "max_limit": 141.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Wall Thickness, T",
        "unit": "mm",
        "measured_value": 3.0,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 12.0,
        "recommended_spec": "12.5 ± 0.5",
        "min_limit": 12.0,
        "max_limit": 13.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height,H",
        "unit": "mm",
        "measured_value": 14.5,
        "recommended_spec": "20.0",
        "min_limit": 19.0,
        "max_limit": 21.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_01-02",
    "equipment_code": "HEL/LAB/MLD/001",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.5,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 49.5,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 6.8,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 7.8,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_01-02",
    "equipment_code": "HEL/LAB/MLD/002",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.0,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 49.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.2,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 8.3,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_03-04",
    "equipment_code": "HEL/LAB/MLD/003",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.2,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 49.5,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.8,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 7.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_03-04",
    "equipment_code": "HEL/LAB/MLD/004",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.4,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 49.5,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.5,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 7.2,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_05-06",
    "equipment_code": "HEL/LAB/MLD/005",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.4,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 49.3,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.1,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 7.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_05-06",
    "equipment_code": "HEL/LAB/MLD/006",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.6,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.0,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 7.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_07-08",
    "equipment_code": "HEL/LAB/MLD/007",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.7,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.3,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 6.5,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_07-08",
    "equipment_code": "HEL/LAB/MLD/008",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.3,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.2,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_09-10",
    "equipment_code": "HEL/LAB/MLD/009",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.6,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.6,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.2,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_09-10",
    "equipment_code": "HEL/LAB/MLD/010",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.5,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.2,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.3,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_11-12",
    "equipment_code": "HEL/LAB/MLD/011",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.7,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.3,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 6.6,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_11-12",
    "equipment_code": "HEL/LAB/MLD/012",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.3,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.1,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_13-14",
    "equipment_code": "HEL/LAB/MLD/013",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.6,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.6,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.2,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_13-14",
    "equipment_code": "HEL/LAB/MLD/014",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.5,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.2,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.9,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_15-16",
    "equipment_code": "HEL/LAB/MLD/015",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.6,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.6,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.3,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_15-16",
    "equipment_code": "HEL/LAB/MLD/016",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.5,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.2,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 7.1,
        "recommended_spec": "5.0",
        "min_limit": 4.5,
        "max_limit": 5.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 13.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_20-21(1ltr)",
    "equipment_code": "HEL/LAB/MLD/020",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 102.1,
        "recommended_spec": "105 ± 0.5",
        "min_limit": 104.5,
        "max_limit": 105.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.4,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 50.7,
        "recommended_spec": "4.5",
        "min_limit": 4.0,
        "max_limit": 5.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 10.53,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "MDD_MOULD",
    "sheet_group": "MDD MOULD_20-21(1ltr)",
    "equipment_code": "HEL/LAB/MLD/021",
    "verification_date": "2025-05-01",
    "verified_by_name": "GD",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 101.4,
        "recommended_spec": "105 ± 0.5",
        "min_limit": 104.5,
        "max_limit": 105.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.3,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Radius, R",
        "unit": "mm",
        "measured_value": 50.65,
        "recommended_spec": "4.5",
        "min_limit": 4.0,
        "max_limit": 5.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 14.4,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "SAND_SSD_MOLD",
    "sheet_group": "SAND SSD MOLD_001",
    "equipment_code": "HEL/SSD/LAB/001",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Cone top Internal Diameter, A",
        "unit": "mm",
        "measured_value": 38.0,
        "recommended_spec": "40 ± 3",
        "min_limit": 37.0,
        "max_limit": 43.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Cone Bottom Internal Diameter, B",
        "unit": "mm",
        "measured_value": 71.3,
        "recommended_spec": "90 ± 3",
        "min_limit": 87.0,
        "max_limit": 93.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Cone Height, C",
        "unit": "mm",
        "measured_value": 96.4,
        "recommended_spec": "75 ± 3",
        "min_limit": 72.0,
        "max_limit": 78.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Metal wall Thickness",
        "unit": "mm",
        "measured_value": 0.3,
        "recommended_spec": "0.8",
        "min_limit": 0.7,
        "max_limit": 0.9,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Tamper Weight",
        "unit": "g",
        "measured_value": 341.5,
        "recommended_spec": "340 ± 15",
        "min_limit": 325.0,
        "max_limit": 355.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Diameter of Tamper",
        "unit": "mm",
        "measured_value": 27.1,
        "recommended_spec": "25 ± 3",
        "min_limit": 22.0,
        "max_limit": 28.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "SAND_SSD_MOLD",
    "sheet_group": "SAND SSD MOLD_002",
    "equipment_code": "HEL/SSD/LAB/002",
    "verification_date": "2025-05-01",
    "verified_by_name": "M.D",
    "items": [
      {
        "component_name": "Cone top Internal Diameter, A",
        "unit": "mm",
        "measured_value": 60.5,
        "recommended_spec": "40 ± 3",
        "min_limit": 37.0,
        "max_limit": 43.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Cone Bottom Internal Diameter, B",
        "unit": "mm",
        "measured_value": 87.8,
        "recommended_spec": "90 ± 3",
        "min_limit": 87.0,
        "max_limit": 93.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Cone Height, C",
        "unit": "mm",
        "measured_value": 80.0,
        "recommended_spec": "75 ± 3",
        "min_limit": 72.0,
        "max_limit": 78.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Metal wall Thickness",
        "unit": "mm",
        "measured_value": 0.3,
        "recommended_spec": "0.8",
        "min_limit": 0.7,
        "max_limit": 0.9,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Tamper Weight",
        "unit": "g",
        "measured_value": 341.5,
        "recommended_spec": "340 ± 15",
        "min_limit": 325.0,
        "max_limit": 355.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Diameter of Tamper",
        "unit": "mm",
        "measured_value": 27.1,
        "recommended_spec": "25 ± 3",
        "min_limit": 22.0,
        "max_limit": 28.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "RAMMER_2_5KG",
    "sheet_group": "2.5 kg MDD RAMMER",
    "equipment_code": "HEL/LAB/MDD/RAM/001",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Guide Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "350.0",
        "min_limit": 349.0,
        "max_limit": 351.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "52.0",
        "min_limit": 51.0,
        "max_limit": 53.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Wall Thickness",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Weight",
        "unit": "kg",
        "measured_value": null,
        "recommended_spec": "2.5kg ± 25g",
        "min_limit": 2.475,
        "max_limit": 2.525,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height of Rammer Rod",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "330.0",
        "min_limit": 329.0,
        "max_limit": 331.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "50 ± 0.5",
        "min_limit": 49.5,
        "max_limit": 50.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "48.0",
        "min_limit": 47.0,
        "max_limit": 49.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "RAMMER_2_5KG",
    "sheet_group": "2.5 kg MDD RAMMER",
    "equipment_code": "HEL/LAB/MDD/RAM/002",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Guide Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "350.0",
        "min_limit": 349.0,
        "max_limit": 351.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "52.0",
        "min_limit": 51.0,
        "max_limit": 53.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Wall Thickness",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Weight",
        "unit": "kg",
        "measured_value": null,
        "recommended_spec": "2.5kg ± 25g",
        "min_limit": 2.475,
        "max_limit": 2.525,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height of Rammer Rod",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "330.0",
        "min_limit": 329.0,
        "max_limit": 331.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "50 ± 0.5",
        "min_limit": 49.5,
        "max_limit": 50.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "48.0",
        "min_limit": 47.0,
        "max_limit": 49.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "RAMMER_4_5KG",
    "sheet_group": "4.5 Kg MDD RAMMER 1",
    "equipment_code": "HEL/LAB/RAM/004",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Guide Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "580.0",
        "min_limit": 579.0,
        "max_limit": 581.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "52.0",
        "min_limit": 51.0,
        "max_limit": 53.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Wall Thickness",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Weight",
        "unit": "kg",
        "measured_value": null,
        "recommended_spec": "4.5kg ± 50g",
        "min_limit": 4.45,
        "max_limit": 4.55,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height of Rammer Rod",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "510.0",
        "min_limit": 509.0,
        "max_limit": 511.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "50 ± 0.5",
        "min_limit": 49.5,
        "max_limit": 50.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "128.0",
        "min_limit": 127.0,
        "max_limit": 129.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "RAMMER_4_5KG",
    "sheet_group": "4.5 Kg MDD RAMMER 1",
    "equipment_code": "HEL/LAB/RAM/005",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Guide Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "580.0",
        "min_limit": 579.0,
        "max_limit": 581.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "52.0",
        "min_limit": 51.0,
        "max_limit": 53.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Guide Wall Thickness",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "3.0",
        "min_limit": 2.5,
        "max_limit": 3.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Weight",
        "unit": "kg",
        "measured_value": null,
        "recommended_spec": "4.5kg ± 50g",
        "min_limit": 4.45,
        "max_limit": 4.55,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Height of Rammer Rod",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "510.0",
        "min_limit": 509.0,
        "max_limit": 511.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Diameter",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "50 ± 0.5",
        "min_limit": 49.5,
        "max_limit": 50.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Rammer Base Height",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "128.0",
        "min_limit": 127.0,
        "max_limit": 129.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_001-002",
    "equipment_code": "CBR/MLD/001",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.8,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 57.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 6.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_001-002",
    "equipment_code": "CBR/MLD/002",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 148.7,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 56.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 6.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_004-005",
    "equipment_code": "CBR/MLD/004",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 152.6,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 51.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 9.9,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_004-005",
    "equipment_code": "CBR/MLD/005",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.3,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 51.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 5.1,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_006-007",
    "equipment_code": "CBR/MLD/006",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.9,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 55.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 4.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_006-007",
    "equipment_code": "CBR/MLD/007",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.3,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 56.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 5.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_008-009",
    "equipment_code": "CBR/MLD/008",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.7,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 51.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 5.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_008-009",
    "equipment_code": "CBR/MLD/009",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.7,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 51.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 6.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_010-011",
    "equipment_code": "CBR/MLD/0010",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.7,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 50.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 5.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_010-011",
    "equipment_code": "CBR/MLD/011",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.6,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 55.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 5.8,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_012-013",
    "equipment_code": "CBR/MLD/0012",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.0,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 56.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 4.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_012-013",
    "equipment_code": "CBR/MLD/013",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 57.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 5.5,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_015-016",
    "equipment_code": "CBR/MLD/0015",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 60.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 12.0,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_015-016",
    "equipment_code": "CBR/MLD/016",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 57.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 17.0,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_017-018",
    "equipment_code": "CBR/MLD/0017",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 150.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 64.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 7.7,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "CBR_MOULD",
    "sheet_group": "CBR MOULD_017-018",
    "equipment_code": "CBR/MLD/018",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Collar Diameter",
        "unit": "mm",
        "measured_value": 151.1,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Collar Height",
        "unit": "mm",
        "measured_value": 57.0,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base Thickness",
        "unit": "mm",
        "measured_value": 11.0,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  },
  {
    "apparatus_type": "FLAKINESS_INDEX",
    "sheet_group": "FLAKINESS INDEX",
    "equipment_code": "HEL/LAB/FI/001",
    "verification_date": "2025-05-01",
    "verified_by_name": "45778.0",
    "items": [
      {
        "component_name": "Gauge 63.0 to 50.0",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "100.0",
        "min_limit": 99.0,
        "max_limit": 101.0,
        "secondary_measured": null,
        "secondary_recommended": "33.9",
        "secondary_min": 32.9,
        "secondary_max": 34.9
      },
      {
        "component_name": "Gauge 50.0 to 37.5",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "90.0",
        "min_limit": 89.0,
        "max_limit": 91.0,
        "secondary_measured": null,
        "secondary_recommended": "26.3",
        "secondary_min": 25.3,
        "secondary_max": 27.3
      },
      {
        "component_name": "Gauge 37.5 to 28.0",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "80.0",
        "min_limit": 79.0,
        "max_limit": 81.0,
        "secondary_measured": null,
        "secondary_recommended": "19.7",
        "secondary_min": 18.7,
        "secondary_max": 20.7
      },
      {
        "component_name": "Gauge 28.0 to 20",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "60.0",
        "min_limit": 59.0,
        "max_limit": 61.0,
        "secondary_measured": null,
        "secondary_recommended": "14.4",
        "secondary_min": 13.4,
        "secondary_max": 15.4
      },
      {
        "component_name": "Gauge 20.0 to 14.0",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "50.0",
        "min_limit": 49.0,
        "max_limit": 51.0,
        "secondary_measured": null,
        "secondary_recommended": "10.2",
        "secondary_min": 9.2,
        "secondary_max": 11.2
      },
      {
        "component_name": "Gauge 14.0 to 10.0",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "40.0",
        "min_limit": 39.0,
        "max_limit": 41.0,
        "secondary_measured": null,
        "secondary_recommended": "7.2",
        "secondary_min": 6.7,
        "secondary_max": 7.7
      },
      {
        "component_name": "Gauge 10.0 to 6.3",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "30.0",
        "min_limit": 29.0,
        "max_limit": 31.0,
        "secondary_measured": null,
        "secondary_recommended": "4.9",
        "secondary_min": 4.4,
        "secondary_max": 5.4
      }
    ]
  },
  {
    "apparatus_type": "ACV_MOULD_PLUNGER",
    "sheet_group": "ACV MOULD AND PLUNGER",
    "equipment_code": "HEL/LAB/ACV/MLD/01",
    "verification_date": "2025-05-01",
    "verified_by_name": "",
    "items": [
      {
        "component_name": "Cylinder Internal Diameter, A",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "154 ± 0.5",
        "min_limit": 153.5,
        "max_limit": 154.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Cylinder External Diameter, B",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "125 to 140",
        "min_limit": 125.0,
        "max_limit": 140.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Cylinder Minimum Wall Thickness, C",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "16.0",
        "min_limit": 15.0,
        "max_limit": 17.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Plunger Diameter of Piston, D",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "152 ± 0.5",
        "min_limit": 151.5,
        "max_limit": 152.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Plunger Diameter of Stem, E",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": ">95 to  ≤ D",
        "min_limit": 95.0,
        "max_limit": 152.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Plunger Overall Length Piston + Stem, F",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "100 to 115",
        "min_limit": 100.0,
        "max_limit": 115.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Plunger Minimum Depth of Piston, G",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "Not less than 25",
        "min_limit": 25.0,
        "max_limit": null,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Plunger Diameter of Hole, H",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "20 ± 0.1",
        "min_limit": 19.9,
        "max_limit": 20.1,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Baseplate Minimum thickness, I",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "10.0",
        "min_limit": 9.5,
        "max_limit": 10.5,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      },
      {
        "component_name": "Base plate Length of Each Side of Squre, J",
        "unit": "mm",
        "measured_value": null,
        "recommended_spec": "200 to 230",
        "min_limit": 200.0,
        "max_limit": 230.0,
        "secondary_measured": null,
        "secondary_recommended": null,
        "secondary_min": null,
        "secondary_max": null
      }
    ]
  }
] as const

export function ensureMouldVerificationComponents(db: Db, targetSheetId?: number): void {
  const mouldSheets = (
    targetSheetId !== undefined
      ? db
          .prepare(
            `SELECT id, apparatus_type, sheet_group
             FROM equip_verification_sheets
             WHERE id = ? AND apparatus_type IN ('CBR_MOULD', 'MDD_MOULD')`
          )
          .all(targetSheetId)
      : db
          .prepare(
            `SELECT id, apparatus_type, sheet_group
             FROM equip_verification_sheets
             WHERE apparatus_type IN ('CBR_MOULD', 'MDD_MOULD')`
          )
          .all()
  ) as { id: number; apparatus_type: 'CBR_MOULD' | 'MDD_MOULD'; sheet_group: string }[]

  if (mouldSheets.length === 0) return

  const selectItems = db.prepare(
    'SELECT id, component_name, recommended_spec, sort_order FROM equip_verification_items WHERE sheet_id = ? ORDER BY sort_order ASC, id ASC'
  )
  const insertItem = db.prepare(`
    INSERT INTO equip_verification_items (
      sheet_id, sort_order, component_name, unit, measured_value, recommended_spec,
      min_limit, max_limit, secondary_measured, secondary_recommended, secondary_min, secondary_max
    ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?)
  `)
  const updateSort = db.prepare('UPDATE equip_verification_items SET sort_order = ? WHERE id = ?')

  for (const sheet of mouldSheets) {
    const existing = selectItems.all(sheet.id) as {
      id: number
      component_name: string
      recommended_spec: string
      sort_order: number
    }[]
    const is1L =
      sheet.apparatus_type === 'MDD_MOULD' &&
      (sheet.sheet_group.includes('105') || existing.some((it) => it.recommended_spec.includes('105')))
    const template = is1L ? MDD_MOULD_1L_TEMPLATE : EQUIP_VERIF_TEMPLATES[sheet.apparatus_type]

    const existingByName = new Map<string, { id: number; sort_order: number }>()
    for (const it of existing) {
      existingByName.set(it.component_name.trim().toLowerCase(), { id: it.id, sort_order: it.sort_order })
    }

    template.forEach((comp, idx) => {
      const key = comp.component_name.trim().toLowerCase()
      const hit = existingByName.get(key)
      if (hit) {
        if (hit.sort_order !== idx + 1) {
          updateSort.run(idx + 1, hit.id)
        }
      } else {
        insertItem.run(
          sheet.id,
          idx + 1,
          comp.component_name,
          comp.unit,
          comp.recommended_spec,
          comp.min_limit,
          comp.max_limit,
          comp.secondary_recommended ?? null,
          comp.secondary_min ?? null,
          comp.secondary_max ?? null
        )
      }
    })
  }
}

export function seedEquipVerificationData(db: Db): void {
  const tableExists = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'equip_verification_sheets'")
    .get()
  if (!tableExists) return

  const seeded = db
    .prepare("SELECT value FROM application_settings WHERE key = 'seed.equipVerificationApril2025'")
    .get() as { value: string } | undefined

  if (seeded?.value !== '1') {
    const existingCount = (
      db.prepare('SELECT COUNT(*) AS n FROM equip_verification_sheets').get() as { n: number }
    ).n

    if (existingCount === 0) {
      const insSheet = db.prepare(`
        INSERT INTO equip_verification_sheets (
          apparatus_type, sheet_group, equipment_code, verification_date, verified_by_name,
          doc_no, issue_no, rev_no, effective_date, revision_date, status, remarks
        ) VALUES (?, ?, ?, ?, ?, 'HEL/F/15d', '2', '1', '2023-05-01', '2025-04-30', 'OPEN', '')
      `)

      const insItem = db.prepare(`
        INSERT INTO equip_verification_items (
          sheet_id, sort_order, component_name, unit, measured_value, recommended_spec,
          min_limit, max_limit, secondary_measured, secondary_recommended, secondary_min, secondary_max
        ) VALUES (
          @sheet_id, @sort_order, @component_name, @unit, @measured_value, @recommended_spec,
          @min_limit, @max_limit, @secondary_measured, @secondary_recommended, @secondary_min, @secondary_max
        )
      `)

      for (const s of HEL_F_15D_SEED_SHEETS) {
        const res = insSheet.run(
          s.apparatus_type,
          s.sheet_group,
          s.equipment_code,
          s.verification_date,
          s.verified_by_name
        )
        const sheetId = Number(res.lastInsertRowid)
        s.items.forEach((item, idx) => {
          insItem.run({
            sheet_id: sheetId,
            sort_order: idx + 1,
            ...item
          } as unknown as Record<string, string | number | null>)
        })
      }
    }

    db.prepare(
      "INSERT OR REPLACE INTO application_settings (key, value) VALUES ('seed.equipVerificationApril2025', '1')"
    ).run()
  }

  ensureMouldVerificationComponents(db)
}
