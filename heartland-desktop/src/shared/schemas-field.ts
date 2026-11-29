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

export const sptInputSchema = z.object({
  depthFromM: nonNeg.max(1000),
  seatingBlows: z.number().int().min(0).max(500),
  seatingPenetrationMm: z.number().finite().min(0).max(300).default(150),
  increment1Blows: z.number().int().min(0).max(500),
  increment1PenetrationMm: z.number().finite().min(0).max(300).default(150),
  increment2Blows: z.number().int().min(0).max(500),
  increment2PenetrationMm: z.number().finite().min(0).max(300).default(150),
  groundwaterDepthM: nonNeg.max(1000).nullable().optional().default(null),
  soilDescription: z.string().trim().max(500).default(''),
  hammerType: z.string().trim().max(100).default(''),
  energyRatioPct: z.number().finite().min(10).max(120).nullable().optional().default(null),
  cbFactor: z.number().finite().min(0.5).max(1.5).nullable().optional().default(null),
  csFactor: z.number().finite().min(0.5).max(1.5).nullable().optional().default(null),
  crFactor: z.number().finite().min(0.5).max(1.5).nullable().optional().default(null)
})

export const dcpInputSchema = z.object({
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
    .min(2, 'At least two DCP readings are required')
    .max(500)
})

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
  sandBulkDensityMgM3: pos.max(3.5),
  wetExcavatedSoilMassG: pos.max(100_000),
  omcPct: nonNeg.max(500).nullable().optional().default(null),
  mddMgM3: pos.max(3.5).nullable().optional().default(null),
  containers: z.array(fdtContainerSchema).min(1).max(4)
})

const fdtCalibrationSchema = z.object({
  conePours: z.array(z.object({ trayNo: z.string().trim().max(30).optional().default(''), beforeG: nonNeg.max(100_000), afterG: nonNeg.max(100_000) })).max(6),
  sandPours: z.array(z.object({ cylinderNo: z.string().trim().max(30).optional().default(''), beforeG: nonNeg.max(100_000), afterG: nonNeg.max(100_000) })).max(6),
  canVolumeCm3: pos.max(100_000)
})

export const fdtInputSchema = z.object({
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
