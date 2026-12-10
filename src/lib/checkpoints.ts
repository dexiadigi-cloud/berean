import type { HarmonyPass } from '../types'

export interface HarmonyCheckpoint {
  pass: HarmonyPass
  savedAt: string
  label: string
}

export interface CheckpointStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const KEY = 'berean.harmony.checkpoint'

function defaultStorage(): CheckpointStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function loadHarmonyCheckpoint(storage: CheckpointStorage | null = defaultStorage()): HarmonyCheckpoint | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<HarmonyCheckpoint>
    if (!parsed.pass || !Array.isArray(parsed.pass.events) || parsed.pass.events.length === 0) return null
    return {
      pass: parsed.pass,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      label: typeof parsed.label === 'string' ? parsed.label : 'previous pass',
    }
  } catch {
    return null
  }
}

export function saveHarmonyCheckpoint(
  checkpoint: HarmonyCheckpoint,
  storage: CheckpointStorage | null = defaultStorage(),
): void {
  if (!storage) return
  try {
    storage.setItem(KEY, JSON.stringify(checkpoint))
  } catch {
    // storage can be full or blocked; a checkpoint is best-effort
  }
}

export function clearHarmonyCheckpoint(storage: CheckpointStorage | null = defaultStorage()): void {
  if (!storage) return
  try {
    storage.removeItem(KEY)
  } catch {
    // ignore
  }
}
