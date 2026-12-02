import { maxShieldFor, monsterFor } from './engine'
import type { GameState, Totals } from './types'

/**
 * The progress worth carrying to another browser profile.
 *
 * Only progress is synced, never a reading: the fight itself, the current
 * reading and the hourly history stay on the device that observed them, so a
 * second machine never claims glucose data it did not see.
 */
export type Progress = {
  /** Wall clock when this progress was written. */
  savedAt: number
  level: number
  xp: number
  floor: number
  defeated: number
  bestStreakMinutes: number
  badges: string[]
  totals: Totals
}

export function progressOf(state: GameState, savedAt: number): Progress {
  return {
    savedAt,
    level: state.level,
    xp: state.xp,
    floor: state.floor,
    defeated: state.defeated,
    bestStreakMinutes: state.bestStreakMinutes,
    badges: [...state.badges],
    totals: { ...state.totals },
  }
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.round(Math.min(max, Math.max(min, parsed)))
}

/** Synced progress is untrusted storage like every other save. */
export function parseProgress(value: unknown): Progress | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.savedAt !== 'number' || !Number.isFinite(record.savedAt)) {
    return null
  }
  const totals = (record.totals ?? {}) as Record<string, unknown>
  return {
    savedAt: record.savedAt,
    level: num(record.level, 1, 1, 999),
    xp: num(record.xp, 0, 0, 1_000_000),
    floor: num(record.floor, 1, 1, 9999),
    defeated: num(record.defeated, 0, 0, 1_000_000),
    bestStreakMinutes: num(record.bestStreakMinutes, 0, 0, 1_000_000),
    badges: Array.isArray(record.badges)
      ? record.badges.filter((id): id is string => typeof id === 'string').slice(0, 12)
      : [],
    totals: {
      hits: num(totals.hits, 0, 0, 1_000_000),
      crits: num(totals.crits, 0, 0, 1_000_000),
      misses: num(totals.misses, 0, 0, 1_000_000),
      recoveries: num(totals.recoveries, 0, 0, 1_000_000),
      inRangeMs: num(totals.inRangeMs, 0, 0, 1e12),
      observedMs: num(totals.observedMs, 0, 0, 1e12),
    },
  }
}

/** A remote progress only wins when it is further along the same curve. */
export function aheadOf(remote: Progress, local: GameState): boolean {
  if (remote.level !== local.level) return remote.level > local.level
  return remote.xp > local.xp
}

/**
 * Merges synced progress into the local game without touching the fight,
 * the reading or the streaks: those belong to this device's clock. The fight
 * restarts at the saved floor, so nothing is skipped or replayed.
 */
export function adoptProgress(local: GameState, remote: Progress): GameState {
  const level = Math.max(local.level, remote.level)
  const maxShield = maxShieldFor(level)
  const floor = Math.max(local.floor, remote.floor)
  const badges = [...new Set([...local.badges, ...remote.badges])].slice(0, 12)
  return {
    ...local,
    level,
    xp: Math.max(local.xp, remote.xp),
    maxShield,
    shield: maxShield,
    floor,
    monster: monsterFor(floor),
    defeated: Math.max(local.defeated, remote.defeated),
    bestStreakMinutes: Math.max(
      local.bestStreakMinutes,
      remote.bestStreakMinutes,
    ),
    badges,
    totals: {
      hits: Math.max(local.totals.hits, remote.totals.hits),
      crits: Math.max(local.totals.crits, remote.totals.crits),
      misses: Math.max(local.totals.misses, remote.totals.misses),
      recoveries: Math.max(local.totals.recoveries, remote.totals.recoveries),
      inRangeMs: Math.max(local.totals.inRangeMs, remote.totals.inRangeMs),
      observedMs: Math.max(local.totals.observedMs, remote.totals.observedMs),
    },
  }
}
