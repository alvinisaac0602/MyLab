import { mkdirSync, rmSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import type { ImplementedLabTestCode } from '@shared/lab'
import type { AppContext } from '../context'
import type { SessionUser } from '@shared/types'
import { setupFirstDirector, needsSetup, sessionUserById } from './auth'
import { createClient } from './clients'
import { AppError } from './errors'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements, submitFieldTest } from './fieldTests'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from './labTests'
import { approveTest } from './qa'
import { createProject } from './projects'
import { generateReport, issueReportRevision } from './reports'
import { createSample } from './samples'
import { createBorehole, createLocation } from './sitedata'
import { updateLaboratoryProfile } from './laboratoryProfiles'
import { createUser, updateUserSignature } from './users'

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii')
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const crcInput = Buffer.concat([typeBuf, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(crcInput), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

/** Encodes an RGBA bitmap via Node built-in zlib into a PNG data URL (zero dependencies). */
function encodeRgbaPngDataUrl(
  width: number,
  height: number,
  drawPixel: (x: number, y: number) => [number, number, number, number]
): string {
  const stride = width * 4 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = drawPixel(x, y)
      const off = y * stride + 1 + x * 4
      raw[off] = r
      raw[off + 1] = g
      raw[off + 2] = b
      raw[off + 3] = a
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ])
  return `data:image/png;base64,${png.toString('base64')}`
}

export function createSyntheticLogoPngDataUrl(): string {
  return encodeRgbaPngDataUrl(64, 64, (x, y) => {
    const dx = x - 31.5
    const dy = y - 31.5
    const dist = Math.hypot(dx, dy)
    if (dist > 30) return [0, 0, 0, 0]
    if (dist >= 27.5) return [15, 118, 110, 255]
    if (dist <= 26) {
      // Diagonal geometric "A" prism mark
      const inTriangle = dy > -14 && dy < 16 && Math.abs(dx) < (dy + 16) * 0.52
      const innerCut = dy > 2 && dy < 16 && Math.abs(dx) < (dy - 2) * 0.45
      if (inTriangle && !innerCut) return [255, 255, 255, 255]
      return [13, 71, 161, 255]
    }
    return [255, 255, 255, 255]
  })
}

export function createSyntheticStampPngDataUrl(): string {
  return encodeRgbaPngDataUrl(96, 96, (x, y) => {
    const dx = x - 47.5
    const dy = y - 47.5
    const dist = Math.hypot(dx, dy)
    if (Math.abs(dist - 43) <= 2.2 || Math.abs(dist - 36) <= 1.2 || Math.abs(dist - 24) <= 1.2) {
      return [30, 58, 138, 230]
    }
    if (Math.abs(dy + 6) <= 1.2 && Math.abs(dx) <= 22) return [30, 58, 138, 220]
    if (Math.abs(dy - 8) <= 1.2 && Math.abs(dx) <= 22) return [30, 58, 138, 220]
    if (Math.abs(dy) <= 3 && Math.abs(dx) <= 16) return [30, 58, 138, 200]
    return [0, 0, 0, 0]
  })
}

function createSyntheticSignaturePngDataUrl(seedOffset = 0): string {
  return encodeRgbaPngDataUrl(140, 44, (x, y) => {
    const wave = 22 + Math.sin((x + seedOffset * 17) * 0.085) * 9 - x * 0.04
    if (x > 12 && x < 126 && Math.abs(y - wave) < 1.6) {
      return [15, 23, 42, 255]
    }
    if (x > 18 && x < 110 && Math.abs(y - 34) < 0.8) {
      return [51, 65, 85, 190]
    }
    return [0, 0, 0, 0]
  })
}

export async function ensureDemoEnvironmentSeeded(ctx: AppContext): Promise<void> {
  if (!ctx.isDemoMode) return
  if (!needsSetup(ctx.db)) return

  const logoDataUrl = createSyntheticLogoPngDataUrl()
  const stampDataUrl = createSyntheticStampPngDataUrl()

  // Replace default org/lab #1 with 100% synthetic Apex Demo organization — zero Heartland records exist
  ctx.db.prepare("UPDATE organizations SET code = 'APEX', name = 'Apex Geotechnical & Materials Group' WHERE id = 1").run()

  const dirUser = await setupFirstDirector(ctx.db, {
    username: 'demo',
    fullName: 'Dr. Clara Vance',
    email: 'c.vance@apexgeotech.example',
    password: 'DemoLab2026!'
  })

  updateLaboratoryProfile(ctx.db, dirUser, {
    id: 1,
    code: 'APEX-LAB',
    name: 'Apex Geotechnical & Materials Lab',
    tagline: 'Independent Civil Engineering & Construction Materials Testing',
    logoDataUrl,
    address: 'Suite 400, 1250 Meridian Science Park, Riverside District',
    physicalLocation: 'Building C, Materials Testing Wing',
    country: 'Republic of Demo',
    telephone: '+1 (555) 014-8920',
    email: 'testing@apexgeotech.example',
    website: 'https://apexgeotech.example',
    registrationNumber: 'REG-APEX-2026',
    accreditationInfo: 'Demo Quality Management Lab',
    reportHeader: 'APEX GEOTECHNICAL & MATERIALS LAB',
    reportFooter: 'Apex Geotechnical & Materials Lab',
    reportIdPrefix: 'APEX',
    reportDisclaimer1:
      '1 DISCLAIMER - Test results relate strictly to the synthetic demonstration samples evaluated by Apex Geotechnical & Materials Lab.',
    reportDisclaimer2:
      '2 This demonstration certificate may only be reproduced in full with authorization from Apex Geotechnical & Materials Lab.',
    showSignatures: true,
    showStamp: true,
    stampDataUrl,
    useLegacyCrest: false,
    defaultUnitsSystem: 'SI',
    enabledModules: [],
    applicableStandards: ['BS 1377-2:1990', 'ASTM D1883-21', 'BS EN 12390-3:2019', 'TRL ORN 8'],
    dateFormat: 'YYYY-MM-DD',
    decimalPlaces: 2,
    reportPreferences: {}
  })

  const techRec = await createUser(ctx.db, dirUser, {
    username: 'a.mensah',
    fullName: 'Alex Mensah',
    email: 'a.mensah@apexgeotech.example',
    password: 'DemoTech2026!',
    role: 'TECHNICIAN'
  })
  const engRec = await createUser(ctx.db, dirUser, {
    username: 'e.okafor',
    fullName: 'Eng. Ebele Okafor',
    email: 'e.okafor@apexgeotech.example',
    password: 'DemoEng2026!',
    role: 'ENGINEER'
  })

  const tech: SessionUser = sessionUserById(ctx.db, techRec.id)!
  const eng: SessionUser = sessionUserById(ctx.db, engRec.id)!

  updateUserSignature(ctx.db, dirUser, tech.id, { signatureDataUrl: createSyntheticSignaturePngDataUrl(1), stampDataUrl: null })
  updateUserSignature(ctx.db, dirUser, eng.id, { signatureDataUrl: createSyntheticSignaturePngDataUrl(2), stampDataUrl })
  updateUserSignature(ctx.db, dirUser, dirUser.id, { signatureDataUrl: createSyntheticSignaturePngDataUrl(3), stampDataUrl })

  const client = createClient(ctx.db, dirUser, {
    name: 'Meridian Infrastructure Partners',
    contactPerson: 'S. Patel, Project Director',
    email: 'projects@meridian-infra.example',
    phone: '+1 (555) 019-4400',
    address: '880 Transit Boulevard, Metro Center'
  })

  const proj = createProject(ctx.db, dirUser, {
    name: 'Central Bypass Highway Investigation',
    clientId: client.id,
    location: 'Route Segment KM 12+000 – KM 18+500',
    projectType: 'Road and Pavement',
    consultingEngineerId: eng.id,
    assignments: [
      { userId: eng.id, role: 'ENGINEER' },
      { userId: tech.id, role: 'TECHNICIAN' }
    ]
  })

  const loc1 = createLocation(ctx.db, tech, { projectId: proj.id, name: 'North Interchange — KM 12+400' })
  const loc2 = createLocation(ctx.db, tech, { projectId: proj.id, name: 'River Crossing Bridge Abutment' })
  const bh1 = createBorehole(ctx.db, tech, { projectId: proj.id, locationId: loc1.id, reference: 'BH-D01', depthM: 15 })
  const bh2 = createBorehole(ctx.db, tech, { projectId: proj.id, locationId: loc2.id, reference: 'BH-D02', depthM: 22 })

  const smp1 = createSample(ctx.db, tech, { projectId: proj.id, locationId: loc1.id, boreholeId: bh1.id, sampleType: 'BULK' })
  const smp2 = createSample(ctx.db, tech, { projectId: proj.id, locationId: loc2.id, boreholeId: bh2.id, sampleType: 'BULK' })
  const smpCube = createSample(ctx.db, tech, { projectId: proj.id, locationId: loc2.id, sampleType: 'CONCRETE_CUBE' })

  const createAndApproveLab = (
    sampleId: number,
    code: ImplementedLabTestCode,
    rawInput: Parameters<typeof saveLabMeasurements>[2]['rawInput']
  ) => {
    const stdId = listStandards(ctx.db, { testTypeCode: code })[0].id
    const lt = createLabTest(ctx.db, tech, {
      projectId: proj.id,
      sampleId,
      testTypeCode: code,
      standardEditionId: stdId,
      testDate: '2026-04-12'
    })
    saveLabMeasurements(ctx.db, tech, { id: lt.id, rawInput })
    calculateLabTest(ctx.db, tech, { id: lt.id })
    submitLabTest(ctx.db, tech, { id: lt.id })
    approveTest(ctx.db, eng, { testCategory: 'LAB', testId: lt.id, comments: 'Verified synthetic demonstration test' })
    return lt.id
  }

  const sieveId = createAndApproveLab(smp1.id, 'SIEVE_ANALYSIS', {
    totalDryMassG: 1000,
    panMassG: 42,
    washingUsed: false,
    sieves: [
      { sieveSizeMm: 19, massRetainedG: 0 },
      { sieveSizeMm: 4.75, massRetainedG: 280 },
      { sieveSizeMm: 2.0, massRetainedG: 210 },
      { sieveSizeMm: 0.425, massRetainedG: 268 },
      { sieveSizeMm: 0.075, massRetainedG: 200 }
    ]
  })

  createAndApproveLab(smp1.id, 'ATTERBERG_LIMITS', {
    method: 'CASAGRANDE',
    nonPlastic: false,
    llTrials: [
      { containerId: 'L1', blows: 16, containerMassG: 10.2, wetSoilPlusContainerG: 36.8, drySoilPlusContainerG: 27.6 },
      { containerId: 'L2', blows: 22, containerMassG: 10.1, wetSoilPlusContainerG: 35.2, drySoilPlusContainerG: 26.8 },
      { containerId: 'L3', blows: 29, containerMassG: 10.3, wetSoilPlusContainerG: 34.0, drySoilPlusContainerG: 26.4 },
      { containerId: 'L4', blows: 36, containerMassG: 10.0, wetSoilPlusContainerG: 33.1, drySoilPlusContainerG: 26.1 }
    ],
    plTrials: [
      { containerId: 'P1', containerMassG: 10.0, wetSoilPlusContainerG: 22.8, drySoilPlusContainerG: 20.4 },
      { containerId: 'P2', containerMassG: 10.1, wetSoilPlusContainerG: 23.1, drySoilPlusContainerG: 20.7 }
    ],
    pctPassing425Um: 51,
    mouldNo: 'LSM-D1',
    initialLengthMm: 140,
    finalLengthMm: 129.5
  })

  createAndApproveLab(smp2.id, 'PROCTOR', {
    compactionEffort: 'MODIFIED',
    mouldVolumeCm3: 2305,
    mouldMassG: 4250,
    specificGravityGs: 2.68,
    points: [
      { pointId: '1', waterAddedMl: 180, containerId: 'M1', wetSoilPlusMouldG: 8650, moistureMode: 'DIRECT', directMoisturePct: 8.2 },
      { pointId: '2', waterAddedMl: 240, containerId: 'M2', wetSoilPlusMouldG: 9010, moistureMode: 'DIRECT', directMoisturePct: 10.4 },
      { pointId: '3', waterAddedMl: 300, containerId: 'M3', wetSoilPlusMouldG: 9240, moistureMode: 'DIRECT', directMoisturePct: 12.6 },
      { pointId: '4', waterAddedMl: 360, containerId: 'M4', wetSoilPlusMouldG: 9160, moistureMode: 'DIRECT', directMoisturePct: 14.8 },
      { pointId: '5', waterAddedMl: 420, containerId: 'M5', wetSoilPlusMouldG: 8960, moistureMode: 'DIRECT', directMoisturePct: 17.0 }
    ]
  })

  createAndApproveLab(smpCube.id, 'CUBE_CRUSHING', {
    certificateNo: 'APEX/CERT/CB/26-01',
    sampleReceptionDate: '2026-04-05',
    reportIssueDate: '2026-04-12',
    sampler: 'Alex Mensah',
    quantityReceived: '3 Concrete Cubes (150 mm)',
    concreteGrade: 'C30/37',
    targetStrengthMpa: 30,
    castingDate: '2026-03-15',
    testingDate: '2026-04-12',
    curingCondition: 'Water tank 20±2 °C',
    specimens: [
      { cubeId: 'CB-01', testItem: 'Bridge Pier 1', dateMade: '2026-03-15', dateTested: '2026-04-12', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8140, failureLoadKn: 790, requiredStrengthMpa: 30, failureMode: 'Satisfactory' },
      { cubeId: 'CB-02', testItem: 'Bridge Pier 1', dateMade: '2026-03-15', dateTested: '2026-04-12', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8125, failureLoadKn: 805, requiredStrengthMpa: 30, failureMode: 'Satisfactory' },
      { cubeId: 'CB-03', testItem: 'Bridge Pier 1', dateMade: '2026-03-15', dateTested: '2026-04-12', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8160, failureLoadKn: 782, requiredStrengthMpa: 30, failureMode: 'Satisfactory' }
    ]
  })

  const dcpStd = listFieldStandards(ctx.db, { testTypeCode: 'DCP' })[0].id
  const dcp = createFieldTest(ctx.db, tech, {
    projectId: proj.id,
    locationId: loc1.id,
    testTypeCode: 'DCP',
    standardEditionId: dcpStd,
    testDate: '2026-04-10'
  })
  saveFieldMeasurements(ctx.db, tech, {
    id: dcp.id,
    rawInput: {
      initialDepthMm: 0,
      soilProfileNotes: 'Compacted granular subbase over firm silty clay',
      includeEmpiricalCbrEstimate: true,
      readings: [
        { cumulativeBlows: 0, penetrationMm: 0 },
        { cumulativeBlows: 10, penetrationMm: 85 },
        { cumulativeBlows: 25, penetrationMm: 245 },
        { cumulativeBlows: 45, penetrationMm: 470 },
        { cumulativeBlows: 70, penetrationMm: 760 }
      ]
    }
  })
  calculateFieldTest(ctx.db, tech, { id: dcp.id })
  submitFieldTest(ctx.db, tech, { id: dcp.id })
  approveTest(ctx.db, eng, { testCategory: 'FIELD', testId: dcp.id, comments: 'Approved field investigation' })

  const indRep = await generateReport(ctx, eng, {
    projectId: proj.id,
    reportKind: 'INDIVIDUAL_LAB',
    targetId: sieveId,
    notes: 'Demonstration sample laboratory test report.'
  })
  await issueReportRevision(ctx, dirUser, { revisionId: indRep.revisions[0].id })

  const consRep = await generateReport(ctx, eng, {
    projectId: proj.id,
    reportKind: 'CONSOLIDATED_PROJECT',
    notes: 'Demonstration consolidated project engineering report.'
  })
  await issueReportRevision(ctx, dirUser, { revisionId: consRep.revisions[0].id })
}

export async function resetDemoEnvironment(ctx: AppContext): Promise<void> {
  if (!ctx.isDemoMode) {
    throw new AppError('FORBIDDEN', 'Resetting data is only allowed inside the isolated MyLab Demo Environment.')
  }
  const normalizedDir = resolve(ctx.dataDir)
  const dirBase = basename(normalizedDir).toLowerCase()
  if (dirBase === 'heartland-desktop' || dirBase === 'heartland-desktop-dev') {
    throw new AppError('FORBIDDEN', 'Refusing to reset production or development laboratory storage directory.')
  }

  ctx.close()
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(ctx.dbPath + suffix, { force: true })
  }
  for (const dir of [ctx.reportsDir, ctx.attachmentsDir, ctx.backupDir]) {
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
  }
  ctx.reopen()
  await ensureDemoEnvironmentSeeded(ctx)
}
