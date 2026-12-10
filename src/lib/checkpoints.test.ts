import { describe, expect, it } from 'vitest'
import type { HarmonyPass } from '../types'
import {
  clearHarmonyCheckpoint,
  loadHarmonyCheckpoint,
  saveHarmonyCheckpoint,
  type CheckpointStorage,
} from './checkpoints'

function fakeStorage(): CheckpointStorage {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  }
}

const pass: HarmonyPass = {
  translation: 'Test',
  generatedBy: 'test',
  generatedAt: '2026-12-10',
  scope: 'test',
  events: [
    {
      id: 'e1',
      order: 1,
      period: 'Resurrection',
      title: 'Test',
      summary: 's',
      accounts: [{ book: 'John', reference: '20:1' }],
    },
  ],
}

describe('harmony checkpoints', () => {
  it('round-trips a pass', () => {
    const storage = fakeStorage()
    saveHarmonyCheckpoint({ pass, savedAt: '2026-12-10T00:00:00Z', label: 'live' }, storage)
    const loaded = loadHarmonyCheckpoint(storage)
    expect(loaded?.pass.events).toHaveLength(1)
    expect(loaded?.label).toBe('live')
  })

  it('clears a checkpoint', () => {
    const storage = fakeStorage()
    saveHarmonyCheckpoint({ pass, savedAt: '', label: 'live' }, storage)
    clearHarmonyCheckpoint(storage)
    expect(loadHarmonyCheckpoint(storage)).toBeNull()
  })

  it('rejects malformed or empty checkpoints', () => {
    const storage = fakeStorage()
    storage.setItem('berean.harmony.checkpoint', '{"pass":{"events":[]}}')
    expect(loadHarmonyCheckpoint(storage)).toBeNull()
    storage.setItem('berean.harmony.checkpoint', 'not json')
    expect(loadHarmonyCheckpoint(storage)).toBeNull()
  })

  it('is a no-op without storage', () => {
    expect(loadHarmonyCheckpoint(null)).toBeNull()
    expect(() => saveHarmonyCheckpoint({ pass, savedAt: '', label: 'x' }, null)).not.toThrow()
  })
})
