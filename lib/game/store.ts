import { get, getSync, set, setSync } from '../platform'
import type { AwayMark } from './away'
import { parseCgmReading, type CgmReading } from './bridge'
import { leaseIsFresh, type FeedClock } from './clock'
import { createInitialState } from './engine'
import {
  hudFrom,
  parseAwayMark,
  parseGameState,
  parseHud,
  sanitizeSettings,
  type HudSnapshot,
} from './save'
import {
  adoptProgress,
  aheadOf,
  parseProgress,
  progressOf,
} from './sync'
import type { GameState, GlucoseSample, Settings } from './types'

/** Every storage key lives here so the panel, popup and worker cannot drift. */
export const KEYS = {
  game: 'sokeri.game',
  settings: 'sokeri.settings',
  hud: 'sokeri.hud',
  feed: 'sokeri.feed',
  reading: 'sokeri.reading',
  lastReading: 'sokeri.lastReading',
  panel: 'sokeri.panel',
  away: 'sokeri.away',
  health: 'sokeri.health',
  progress: 'sokeri.progress',
} as const

/** Chrome caps sync writes; one a minute is plenty for progress. */
const SYNC_THROTTLE_MS = 60_000
let lastSyncAt = 0

/** How long the panel's claim keeps the background from ticking. */
export const PANEL_LEASE_MS = 20_000

export async function readSettings(): Promise<Settings> {
  return sanitizeSettings(await get(KEYS.settings))
}

export async function writeSettings(settings: Settings): Promise<void> {
  await set({ [KEYS.settings]: settings })
}

export async function readGame(now = Date.now()): Promise<GameState> {
  return parseGameState(await get(KEYS.game), now) ?? createInitialState(now)
}

export async function readHud(): Promise<HudSnapshot | null> {
  return parseHud(await get(KEYS.hud))
}

export async function readFeed(): Promise<FeedClock | null> {
  const value = await get(KEYS.feed)
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.at !== 'number' || typeof record.clock !== 'number') return null
  return { at: record.at, clock: record.clock }
}

/**
 * Persists the state together with its glanceable snapshot and the demo clock
 * anchor, so whoever resumes knows exactly where the game clock stood.
 */
export async function writeGame(
  state: GameState,
  settings: Settings,
  wallNow = Date.now(),
): Promise<void> {
  await set({
    [KEYS.game]: state,
    [KEYS.hud]: hudFrom(state, settings, wallNow),
    [KEYS.feed]: { at: wallNow, clock: state.updatedAt },
  })
  // Sync is opt-in: a profile that never turned it on keeps everything in
  // chrome.storage.local and writes nothing to the synced area.
  if (settings.sync) await pushProgress(state, wallNow)
}

/**
 * Copies progress to the synced area, never a reading or the fight.
 *
 * A profile that is further along is never overwritten: the merge on the
 * other machine adopts the furthest progress and keeps every badge.
 */
export async function pushProgress(
  state: GameState,
  wallNow = Date.now(),
): Promise<void> {
  if (wallNow - lastSyncAt < SYNC_THROTTLE_MS) return
  lastSyncAt = wallNow
  const remote = parseProgress(await getSync(KEYS.progress))
  if (remote && aheadOf(remote, state)) return
  await setSync({ [KEYS.progress]: progressOf(state, wallNow) })
}

/**
 * Adopts progress another profile carried further along, once at boot. Only
 * progress moves: the reading, the streaks and the clock stay here, and the
 * fight restarts at the saved floor so no minute is replayed.
 */
export async function adoptSyncedProgress(
  state: GameState,
): Promise<GameState> {
  const remote = parseProgress(await getSync(KEYS.progress))
  if (!remote || !aheadOf(remote, state)) return state
  return adoptProgress(state, remote)
}

export async function readAwayMark(): Promise<AwayMark | null> {
  return parseAwayMark(await get(KEYS.away))
}

/**
 * Called by the panel only: a reopened panel compares this mark with the stored
 * state to say what the background credited while nobody was watching.
 */
export async function writeAwayMark(
  state: GameState,
  wallNow = Date.now(),
): Promise<void> {
  await set({
    [KEYS.away]: {
      at: wallNow,
      level: state.level,
      defeated: state.defeated,
      inRangeMs: state.totals.inRangeMs,
    },
  })
}

/** The last worker failure, so the panel can say the loop had a problem. */
export type HealthReport = { at: number; message: string }

export async function writeHealth(message: string): Promise<void> {
  await set({ [KEYS.health]: { at: Date.now(), message } })
}

export async function readHealth(): Promise<HealthReport | null> {
  const value = await get(KEYS.health)
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.at !== 'number' || !Number.isFinite(record.at)) return null
  return {
    at: record.at,
    message: typeof record.message === 'string' ? record.message : 'unknown error',
  }
}

/**
 * Writes a reading from any feed into the contract the worker ingests.
 * The worker's own storage listener settles the gap and ticks from there, so
 * a Nightscout poll and a pushed reading take exactly the same path.
 */
export async function publishReading(sample: GlucoseSample): Promise<void> {
  await set({
    [KEYS.reading]: {
      value: sample.value,
      unit: 'mgdl',
      at: sample.at,
    },
  })
}

export async function readReading(): Promise<CgmReading | null> {
  return parseCgmReading(await get(KEYS.lastReading))
}

export async function writeReading(reading: CgmReading | null): Promise<void> {
  await set({ [KEYS.lastReading]: reading })
}

/** Claims the loop for the open panel; refreshed while it is visible. */
export async function claimPanel(): Promise<void> {
  await set({ [KEYS.panel]: { at: Date.now() } })
}

export async function releasePanel(): Promise<void> {
  await set({ [KEYS.panel]: { at: 0 } })
}

export async function panelActive(now = Date.now()): Promise<boolean> {
  const value = await get(KEYS.panel)
  if (!value || typeof value !== 'object') return false
  return leaseIsFresh((value as Record<string, unknown>).at, now, PANEL_LEASE_MS)
}
