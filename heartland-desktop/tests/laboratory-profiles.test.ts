import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { currentSchemaVersion, migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { AppContext } from '../src/main/context'
import {
  createLaboratoryProfile,
  deleteLaboratoryProfile,
  getActiveLaboratoryProfile,
  getPublicLaboratoryIdentity,
  listLaboratoryProfiles,
  setActiveLaboratoryProfile,
  updateLaboratoryProfile
} from '../src/main/services/laboratoryProfiles'
import { getSettings, updateSettings } from '../src/main/services/settings'
import { makeCtx, seedDirector } from './helpers'

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

describe('Laboratory Profiles & Migration v20', () => {
  it('migrates v19 databases non-destructively and preserves Heartland Engineering Services Laboratory as profile #1', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mylab-v19-mig-'))
    try {
      const file = join(dir, 'v19.sqlite')
      const old = new DatabaseSync(file)
      old.exec('PRAGMA foreign_keys = ON')
      for (const m of migrations.filter((m) => m.version <= 19)) {
        old.exec(m.sql)
      }
      old.exec('PRAGMA user_version = 19')
      old.close()

      const upgraded = new DatabaseSync(file)
      upgraded.exec('PRAGMA foreign_keys = ON')
      const finalVer = migrate(upgraded, { dbPath: file })
      expect(finalVer).toBe(migrations[migrations.length - 1].version)
      expect(upgraded.prepare('PRAGMA foreign_key_check').all()).toEqual([])

      const active = getActiveLaboratoryProfile(upgraded)
      expect(active.id).toBe(1)
      expect(active.code).toBe('HEL-MAIN')
      expect(active.name).toBe('Heartland Engineering Services Laboratory')
      expect(active.country).toBe('Uganda')
      expect(active.accreditationInfo).toBe('UNBS/LRS/0046')
      expect(active.useLegacyCrest).toBe(true)
      upgraded.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)

  it('creates, updates, switches, persists across DB reopen, and enforces safe deletion rules', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      expect(currentSchemaVersion(ctx.db)).toBeGreaterThanOrEqual(20)
      const dir = await seedDirector(ctx)

      const pub1 = getPublicLaboratoryIdentity(ctx.db)
      expect(pub1.name).toBe('Heartland Engineering Services Laboratory')

      const meridian = createLaboratoryProfile(ctx.db, dir, {
        code: 'MERIDIAN-01',
        name: 'Meridian Civil Materials Lab',
        tagline: 'ISO/IEC 17025 Testing Services',
        logoDataUrl: TINY_PNG,
        address: 'Plot 18 Industrial Avenue',
        physicalLocation: 'Building B, Metro Tech Park',
        country: 'Kenya',
        telephone: '+254 700 111 222',
        email: 'lab@meridian-civil.example',
        website: 'https://meridian-civil.example',
        registrationNumber: 'REG-99812',
        accreditationInfo: 'KENAS/TL/204',
        reportHeader: 'MERIDIAN CIVIL MATERIALS LAB',
        reportFooter: 'Meridian Civil Materials Lab',
        reportIdPrefix: 'MCL',
        reportDisclaimer1: 'Results apply solely to tested specimens at Meridian Lab.',
        reportDisclaimer2: 'Do not reproduce in part without written permission.',
        showSignatures: true,
        showStamp: true,
        stampDataUrl: TINY_PNG,
        useLegacyCrest: false,
        defaultUnitsSystem: 'SI',
        enabledModules: ['SIEVE_ANALYSIS', 'CBR', 'PROCTOR'],
        applicableStandards: ['ASTM D1883', 'BS 1377-2'],
        dateFormat: 'DD/MM/YYYY',
        decimalPlaces: 2,
        reportPreferences: { includeStdMethod: true },
        activateImmediately: true
      })

      expect(meridian.isSelectedActive).toBe(true)
      expect(meridian.logoDataUrl).toBe(TINY_PNG)
      expect(getActiveLaboratoryProfile(ctx.db).id).toBe(meridian.id)
      expect(getSettings(ctx.db).laboratoryName).toBe('Meridian Civil Materials Lab')
      expect(getSettings(ctx.db).laboratoryStampDataUrl).toBe(TINY_PNG)

      // Cannot delete currently active profile
      expect(() => deleteLaboratoryProfile(ctx.db, dir, meridian.id)).toThrow(/currently active/)

      // Edit profile
      const edited = updateLaboratoryProfile(ctx.db, dir, {
        ...meridian,
        name: 'Meridian Testing & Calibration Ltd',
        telephone: '+254 700 999 000'
      })
      expect(edited.name).toBe('Meridian Testing & Calibration Ltd')
      expect(getSettings(ctx.db).laboratoryName).toBe('Meridian Testing & Calibration Ltd')

      // Switch back to Heartland profile (#1)
      const switched = setActiveLaboratoryProfile(ctx.db, dir, 1)
      expect(switched.code).toBe('HEL-MAIN')
      expect(getSettings(ctx.db).laboratoryName).toBe('Heartland Engineering Services Laboratory')

      // Delete non-active unreferenced Meridian profile succeeds
      deleteLaboratoryProfile(ctx.db, dir, meridian.id)
      expect(listLaboratoryProfiles(ctx.db)).toHaveLength(1)

      // Switch & persist across reopen
      const second = createLaboratoryProfile(ctx.db, dir, {
        code: 'NORDIC-LAB',
        name: 'Nordic Geotech Laboratory',
        tagline: 'Precision Geotechnics',
        logoDataUrl: TINY_PNG,
        address: 'Fjordvei 12',
        physicalLocation: '',
        country: 'Norway',
        telephone: '+47 22 00 11 22',
        email: 'info@nordic-geotech.example',
        website: '',
        registrationNumber: 'NO-4421',
        accreditationInfo: '',
        reportHeader: '',
        reportFooter: '',
        reportIdPrefix: 'NGL',
        reportDisclaimer1: '',
        reportDisclaimer2: '',
        showSignatures: true,
        showStamp: true,
        stampDataUrl: TINY_PNG,
        useLegacyCrest: false,
        defaultUnitsSystem: 'SI',
        enabledModules: [],
        applicableStandards: [],
        dateFormat: 'YYYY-MM-DD',
        decimalPlaces: 2,
        reportPreferences: {},
        activateImmediately: true
      })

      ctx.close()
      const reopened = new AppContext(ctx.dataDir)
      try {
        const persisted = getActiveLaboratoryProfile(reopened.db)
        expect(persisted.id).toBe(second.id)
        expect(persisted.name).toBe('Nordic Geotech Laboratory')
        expect(persisted.logoDataUrl).toBe(TINY_PNG)
      } finally {
        reopened.close()
      }
    } finally {
      cleanup()
    }
  }, 60_000)

  it('keeps active profile name/address/stamp synced when saving legacy settings endpoints', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const dir = await seedDirector(ctx)
      const cur = getSettings(ctx.db)
      const next = updateSettings(ctx.db, dir, {
        ...cur,
        laboratoryAddress: 'Updated Test Campus Plot 5',
        laboratoryStampDataUrl: TINY_PNG
      })
      expect(next.laboratoryAddress).toBe('Updated Test Campus Plot 5')
      expect(next.laboratoryStampDataUrl).toBe(TINY_PNG)
      expect(getActiveLaboratoryProfile(ctx.db).address).toBe('Updated Test Campus Plot 5')
    } finally {
      cleanup()
    }
  })
})

