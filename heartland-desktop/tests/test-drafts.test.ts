import { describe, expect, it } from 'vitest'
import {
  clearTestDraft,
  draftKey,
  hasTestDraft,
  loadTestDraft,
  saveTestDraft,
  type DraftStorageLike
} from '../src/renderer/src/utils/testDrafts'

function makeMemoryStorage(): DraftStorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val)
    },
    removeItem: (key) => {
      map.delete(key)
    }
  }
}

describe('Local raw measurement draft persistence', () => {
  it('saves, detects, restores, and clears drafts for lab and field tests', () => {
    const storage = makeMemoryStorage()

    expect(hasTestDraft('lab', 42, storage)).toBe(false)
    expect(loadTestDraft('lab', 42, null, storage)).toBeNull()

    const payload = {
      totalDryMassG: 2544.39,
      washingUsed: true,
      dryMassAfterWashingG: 1607.7,
      panMassG: 2.9,
      sieves: [{ sieveSizeMm: 9.5, massRetainedG: 263 }]
    }

    const saved = saveTestDraft('lab', 42, 10, payload, storage)
    expect(saved).not.toBeNull()
    expect(hasTestDraft('lab', 42, storage)).toBe(true)

    const loaded = loadTestDraft<typeof payload>('lab', 42, 10, storage)
    expect(loaded?.rawInput).toEqual(payload)
    expect(loaded?.baseMeasurementId).toBe(10)

    // Field draft for same numeric ID uses a separate storage key
    saveTestDraft('field', 42, null, { blows: [3, 5, 7] }, storage)
    expect(draftKey('lab', 42)).not.toBe(draftKey('field', 42))
    expect(loadTestDraft('field', 42, null, storage)?.rawInput).toEqual({ blows: [3, 5, 7] })

    clearTestDraft('lab', 42, storage)
    expect(hasTestDraft('lab', 42, storage)).toBe(false)
    expect(hasTestDraft('field', 42, storage)).toBe(true)
  })

  it('ignores stale drafts when database measurements advance to a newer revision', () => {
    const storage = makeMemoryStorage()
    saveTestDraft('lab', 7, 100, { moisture: 11.5 }, storage)

    expect(loadTestDraft('lab', 7, 100, storage)?.rawInput).toEqual({ moisture: 11.5 })
    expect(loadTestDraft('lab', 7, 101, storage)).toBeNull()
  })

  it('handles corrupted storage JSON safely without throwing', () => {
    const storage = makeMemoryStorage()
    storage.setItem(draftKey('lab', 9), '{not-valid-json')
    expect(loadTestDraft('lab', 9, null, storage)).toBeNull()
  })
})
