import { z } from 'zod'
import { FIELD_TEST_TYPES, REBOUND_ORIENTATIONS } from './field'
import { TEST_WORKFLOW_STATUSES } from './lab'

const id = z.number().int().positive()
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const nonNeg = z.number().finite().min(0, 'Value cannot be negative')
const pos = z.number().finite().positive('Value must be greater than zero')
const optDateStr = z.union([z.literal(''), dateStr]).optional().default('')

export const sptExcelRowInputSchema = z.object({
  bhNo: z.string().trim().max(100).optional().default(''),
  depthFromM: nonNeg.max(1000),
  depthToM: nonNeg.max(1000),
  blowsText: z.string().trim().max(100).default(''),
  measuredN: z.number().int().min(0).max(500).nullable().optional(),
  soilConsistency: z.string().trim().max(100).optional().default('Very Dense'),
  cn: nonNeg.max(10).optional().default(1),
  eta1: nonNeg.max(10).optional().default(0.91),
  eta2: nonNeg.max(10).optional().default(0.75),
  eta3: nonNeg.max(10).optional().default(1),
  eta4: nonNeg.max(10).optional().default(1)
})

export const sptInputSchema = z.object({
  depthFromM: nonNeg.max(1000).default(1.5),
  seatingBlows: z.number().int().min(0).max(500).default(3),
  seatingPenetrationMm: z.number().finite().min(0).max(300).default(150),
  increment1Blows: z.number().int().min(0).max(500).default(5),
  increment1PenetrationMm: z.number().finite().min(0).max(300).default(150),
  increment2Blows: z.number().int().min(0).max(500).default(6),
  increment2PenetrationMm: z.number().finite().min(0).max(300).default(150),
  groundwaterDepthM: nonNeg.max(1000).nullable().optional().default(null),
  soilDescription: z.string().trim().max(500).default(''),
  hammerType: z.string().trim().max(100).default(''),
  energyRatioPct: z.number().finite().min(10).max(120).nullable().optional().default(null),
  cbFactor: z.number().finite().min(0.5).max(1.5).nullable().optional().default(null),
  csFactor: z.number().finite().min(0.5).max(1.5).nullable().optional().default(null),
  crFactor: z.number().finite().min(0.5).max(1.5).nullable().optional().default(null),
  // Heartland Excel-Format Enhancements (HLE/TF/FD/06)
  entryMode: z.enum(['HEARTLAND_EXCEL', 'LEGACY']).optional(),
  bhNo: z.string().trim().max(120).optional().default(''),
  projectTitle: z.string().trim().max(250).optional().default(''),
  clientName: z.string().trim().max(150).optional().default(''),
  clientContact: z.string().trim().max(150).optional().default(''),
  clientAddress: z.string().trim().max(250).optional().default(''),
  location: z.string().trim().max(150).optional().default(''),
  testingDate: z.string().trim().max(40).optional().default(''),
  technicianName: z.string().trim().max(120).optional().default(''),
  qualityManagerName: z.string().trim().max(120).optional().default(''),
  excelRows: z.array(sptExcelRowInputSchema).max(500).optional()
})

const dcpExcelRowSchema = z.object({
  blows: z.number().int().min(1, 'Blows per reading must be >= 1').max(500),
  scaleReadingMm: nonNeg.max(5000),
  rodExtended: z.boolean().optional().default(false)
})

const dcpBearingOverrideSchema = z.object({
  depthM: pos.max(100),
  penetrationIndexMmPerBlow: pos.max(2000)
})

export const dcpPointInputSchema = z.object({
  pointId: z.string().trim().max(60).optional(),
  testPoint: z.string().trim().max(120).optional().default(''),
  soilProfileNotes: z.string().trim().max(500).optional().default(''),
  weather: z.string().trim().max(60).optional().default(''),
  technicianName: z.string().trim().max(120).optional().default(''),
  zeroReadingMm: nonNeg.max(5000).default(0),
  testStartDepthM: nonNeg.max(100).default(0),
  rodExtensionOffsetMm: nonNeg.max(500).default(0),
  cbrCorrelation: z.enum(['HEARTLAND_TRL', 'ASTM_USACE']).optional(),
  bearingIntervalM: pos.max(10).optional(),
  bearingFactorOfSafety: pos.max(20).optional(),
  excelRows: z.array(dcpExcelRowSchema).min(1, 'At least one DCP reading row is required').max(500),
  bearingOverrides: z.array(dcpBearingOverrideSchema).max(200).optional()
})

export const dcpInputSchema = z
  .object({
    initialDepthMm: nonNeg.max(5000).default(0),
    soilProfileNotes: z.string().trim().max(500).default(''),
    includeEmpiricalCbrEstimate: z.boolean().default(false),
    readings: z
      .array(
        z.object({
          cumulativeBlows: z.number().int().min(0).max(5000),
          penetrationMm: nonNeg.max(5000)
        })
      )
      .max(500)
      .default([]),
    entryMode: z.enum(['HEARTLAND_EXCEL', 'LEGACY']).optional(),
    testPoint: z.string().trim().max(120).optional().default(''),
    weather: z.string().trim().max(60).optional().default(''),
    technicianName: z.string().trim().max(120).optional().default(''),
    analystName: z.string().trim().max(120).optional().default(''),
    qualityManagerName: z.string().trim().max(120).optional().default(''),
    zeroReadingMm: nonNeg.max(5000).optional(),
    testStartDepthM: nonNeg.max(100).optional(),
    rodExtensionOffsetMm: nonNeg.max(500).optional(),
    cbrCorrelation: z.enum(['HEARTLAND_TRL', 'ASTM_USACE']).optional(),
    bearingIntervalM: pos.max(10).optional(),
    bearingFactorOfSafety: pos.max(20).optional(),
    excelRows: z.array(dcpExcelRowSchema).max(500).optional(),
    bearingOverrides: z.array(dcpBearingOverrideSchema).max(200).optional(),
    points: z.array(dcpPointInputSchema).min(1).max(30).optional()
  })
  .refine(
    (d) =>
      (d.points && d.points.length >= 1) ||
      (d.excelRows && d.excelRows.length >= 1) ||
      d.readings.length >= 2,
    { message: 'At least two DCP readings (or one Excel reading row) are required' }
  )

const fdtContainerSchema = z.object({
  containerNo: z.string().trim().max(40).default(''),
  wetPlusContainerG: nonNeg.max(50_000).nullable().optional().default(null),
  dryPlusContainerG: nonNeg.max(50_000).nullable().optional().default(null),
  containerMassG: nonNeg.max(10_000).nullable().optional().default(null)
})

const fdtPointSchema = z.object({
  pointId: z.string().trim().min(1, 'Point label is required').max(80),
  offsetFromClM: z.number().finite().min(-500).max(500).nullable().optional().default(null),
  testDepthMm: nonNeg.max(5000).nullable().optional().default(null),
  trayNumber: z.string().trim().max(40).optional().default(''),
  massOfSandG: pos.max(100_000),
  massOfResidueG: nonNeg.max(100_000),
  coneCorrectionMassG: nonNeg.max(20_000),
  sandBulkDensityMgM3: nonNeg.max(3.5).optional().default(0),
  wetExcavatedSoilMassG: pos.max(100_000),
  omcPct: nonNeg.max(500).nullable().optional().default(null),
  mddMgM3: pos.max(3.5).nullable().optional().default(null),
  containers: z.array(fdtContainerSchema).min(1).max(4)
})

const fdtTrayCalibrationSchema = z.object({
  trayNumber: z.string().trim().min(1).max(40),
  sandBulkDensityMgM3: pos.max(3.5).nullable().optional().default(null),
  coneCorrectionMassG: nonNeg.max(20_000).nullable().optional().default(null)
})

const fdtCalibrationSchema = z.object({
  conePours: z.array(z.object({ trayNo: z.string().trim().max(30).optional().default(''), beforeG: nonNeg.max(100_000), afterG: nonNeg.max(100_000) })).max(6),
  sandPours: z.array(z.object({ cylinderNo: z.string().trim().max(30).optional().default(''), beforeG: nonNeg.max(100_000), afterG: nonNeg.max(100_000) })).max(6),
  canVolumeCm3: pos.max(100_000)
})

export const fdtInputSchema = z.object({
  certificateNo: z.string().trim().max(80).optional().default(''),
  reportIssueDate: optDateStr,
  preparedBy: z.string().trim().max(100).optional().default(''),
  reviewedBy: z.string().trim().max(100).optional().default(''),
  approvedBy: z.string().trim().max(100).optional().default(''),
  labRefNo: z.string().trim().max(80).optional().default(''),
  materialDescription: z.string().trim().max(200).optional().default(''),
  structureLayer: z.string().trim().max(120).optional().default(''),
  testPosition: z.string().trim().max(200).optional().default(''),
  minCompactionSpecPct: nonNeg.max(150).nullable().optional().default(null),
  remark: z.string().trim().max(1000).optional().default(''),
  sandBulkDensityMgM3: pos.max(3.5),
  coneCorrectionMassG: nonNeg.max(20_000),
  initialSandPlusCylinderMassG: pos.max(100_000),
  finalSandPlusCylinderMassG: nonNeg.max(100_000),
  wetExcavatedSoilMassG: pos.max(100_000),
  moistureMode: z.enum(['DIRECT', 'OVEN_DRY']).default('OVEN_DRY'),
  directMoisturePct: nonNeg.max(500).nullable().optional().default(null),
  containerMassG: nonNeg.max(10_000).nullable().optional().default(null),
  wetSoilPlusContainerG: nonNeg.max(50_000).nullable().optional().default(null),
  drySoilPlusContainerG: nonNeg.max(50_000).nullable().optional().default(null),
  mddMgM3: pos.max(3.5).nullable().optional().default(null),
  trayCalibrations: z.array(fdtTrayCalibrationSchema).max(12).optional(),
  points: z.array(fdtPointSchema).max(12).optional(),
  calibration: fdtCalibrationSchema.optional()
})

export const reboundHammerInputSchema = z.object({
  concreteElementId: z.string().trim().min(1, 'Concrete element ID is required').max(100),
  testLocationNote: z.string().trim().max(200).default(''),
  hammerSerialNo: z.string().trim().max(80).default(''),
  calibrationDate: dateStr.nullable().optional().default(null),
  orientation: z.enum(REBOUND_ORIENTATIONS).default('HORIZONTAL'),
  orientationCorrection: z.number().finite().min(-20).max(20).default(0),
  readings: z
    .array(z.number().finite().min(10, 'Rebound reading must be >= 10').max(100, 'Rebound reading must be <= 100'))
    .min(1, 'At least one rebound reading is required')
    .max(50)
})

export const fieldStandardsQuerySchema = z.object({
  testTypeCode: z.enum(FIELD_TEST_TYPES).optional()
}).default({})

export const fieldListSchema = z.object({
  projectId: id.optional(),
  locationId: id.optional(),
  boreholeId: id.optional(),
  testTypeCode: z.enum(FIELD_TEST_TYPES).optional(),
  status: z.enum(TEST_WORKFLOW_STATUSES).optional(),
  search: z.string().trim().max(100).optional()
}).default({})

export const fieldIdSchema = z.object({ id })

export const fieldCreateSchema = z.object({
  projectId: id,
  locationId: id,
  boreholeId: id.nullable().optional(),
  testTypeCode: z.enum(FIELD_TEST_TYPES),
  standardEditionId: id,
  testReference: z.string().trim().max(40).default(''),
  testDate: dateStr.nullable().optional(),
  notes: z.string().trim().max(1000).default('')
})

export const fieldSaveMeasurementsSchema = z.object({
  id,
  rawInput: z.unknown()
})

export const fieldCalculateSchema = z.object({ id })
export const fieldSubmitSchema = z.object({ id })
export const fieldDeleteSchema = z.object({ id, reason: z.string().trim().max(500).default('') })
export const sptExportXlsxSchema = z
  .object({
    id: id.optional(),
    projectId: id.optional()
  })
  .refine((d) => d.id !== undefined || d.projectId !== undefined, {
    message: 'Specify a field test id or projectId'
  })

export const dcpProjectSummarySchema = z.object({ projectId: id })
export const dcpExportXlsxSchema = z
  .object({
    id: id.optional(),
    projectId: id.optional()
  })
  .refine((d) => d.id !== undefined || d.projectId !== undefined, {
    message: 'Specify a field test id or projectId'
  })
