import type { AwayMark } from './away'
import { normalizeNightscoutUrl } from './nightscout'
import {
  BADGE_LABELS,
  createInitialState,
  maxShieldFor,
  monsterFor,
} from './engine'
import { DEFAULT_SETTINGS } from './types'
import type {
  Connection,
  FeedSource,
  GameState,
  HeroMode,
  MonsterKind,
  Settings,
  Unit,
  Zone,
} from './types'

const UNITS: Unit[] = ['mgdl', 'mmol']
const SOURCES: FeedSource[] = ['demo', 'bridge']
const KINDS: MonsterKind[] = ['slime', 'bat', 'wraith', 'golem', 'dragon']
const ZONES: Zone[] = ['low', 'in-range', 'high']
const MODES: HeroMode[] = ['focus', 'hyper', 'hypo']

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function sanitizeSettings(value: unknown): Settings {
  const record = (value ?? {}) as Record<string, unknown>
  const low = clamp(num(record.targetLow, DEFAULT_SETTINGS.targetLow), 50, 130)
  const high = clamp(num(record.targetHigh, DEFAULT_SETTINGS.targetHigh), low + 20, 300)
  return {
    source: SOURCES.includes(record.source as FeedSource)
      ? (record.source as FeedSource)
      : DEFAULT_SETTINGS.source,
    unit: UNITS.includes(record.unit as Unit)
      ? (record.unit as Unit)
      : DEFAULT_SETTINGS.unit,
    targetLow: Math.round(low),
    targetHigh: Math.round(high),
    demoSeed: Math.round(clamp(num(record.demoSeed, DEFAULT_SETTINGS.demoSeed), 1, 9999)),
    demoSpeed: clamp(num(record.demoSpeed, DEFAULT_SETTINGS.demoSpeed), 1, 600),
    notifications: record.notifications === true,
    sync: record.sync === true,
    nightscoutUrl:
      normalizeNightscoutUrl(
        typeof record.nightscoutUrl === 'string' ? record.nightscoutUrl : '',
      ) ?? '',
    nightscoutToken:
      typeof record.nightscoutToken === 'string'
        ? record.nightscoutToken.trim().slice(0, 200)
        : '',
  }
}

function readMonster(value: unknown, floor: number) {
  const fallback = monsterFor(floor)
  if (!value || typeof value !== 'object') return fallback
  const record = value as Record<string, unknown>
  const kind = KINDS.includes(record.kind as MonsterKind)
    ? (record.kind as MonsterKind)
    : fallback.kind
  const maxHp = clamp(num(record.maxHp, fallback.maxHp), 1, 100_000)
  return {
    key: typeof record.key === 'string' ? record.key : fallback.key,
    name: typeof record.name === 'string' ? record.name : fallback.name,
    kind,
    maxHp,
    hp: clamp(num(record.hp, maxHp), 0, maxHp),
  }
}

/**
 * A stored panel mark is untrusted like the rest of storage. Marks written
 * before the rename hold the same milliseconds under `minutesInRange`, so the
 * old name is read too and an existing gap still shows its real length.
 */
export function parseAwayMark(value: unknown): AwayMark | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.at !== 'number' || !Number.isFinite(record.at)) return null
  return {
    at: record.at,
    level: num(record.level, 0),
    defeated: num(record.defeated, 0),
    inRangeMs: num(record.inRangeMs, num(record.minutesInRange, 0)),
  }
}

/** A second panel adopts a stored game only when another writer is ahead. */
export function isNewerGame(next: GameState, current: GameState): boolean {
  return next.updatedAt > current.updatedAt
}

/** Stored progress is treated as untrusted and rebuilt field by field. */
export function parseGameState(value: unknown, now = 0): GameState | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (record.version !== 1) return null

  const base = createInitialState(now)
  const level = Math.round(clamp(num(record.level, 1), 1, 999))
  const maxShield = maxShieldFor(level)
  const floor = Math.round(clamp(num(record.floor, 1), 1, 9999))
  const totals = (record.totals ?? {}) as Record<string, unknown>
  // Saves written before the rename hold the same milliseconds under the
  // `minutes…` names, so each span falls back to its old name.
  const spanMs = (key: string, legacy: string): number =>
    clamp(num(totals[key], num(totals[legacy], 0)), 0, 1e12)
  const reading = record.reading as Record<string, unknown> | null | undefined
  const daily = (record.daily ?? {}) as Record<string, unknown>
  const hour = (record.hour ?? {}) as Record<string, unknown>

  return {
    version: 1,
    level,
    xp: clamp(num(record.xp, 0), 0, 1_000_000),
    maxShield,
    shield: clamp(num(record.shield, base.shield), 0, maxShield),
    power: clamp(num(record.power, 0), 0, 100),
    mode: MODES.includes(record.mode as HeroMode) ? (record.mode as HeroMode) : 'focus',
    zone: ZONES.includes(record.zone as Zone) ? (record.zone as Zone) : 'in-range',
    reading:
      reading && typeof reading.value === 'number' && Number.isFinite(reading.value)
        ? {
            value: reading.value,
            slope: num(reading.slope, 0),
            at: num(reading.at, now),
          }
        : null,
    connection: (['demo', 'live', 'stale'] as Connection[]).includes(
      record.connection as Connection,
    )
      ? (record.connection as Connection)
      : 'stale',
    inRangeCarryMs: clamp(num(record.inRangeCarryMs, 0), 0, 60_000),
    awayMs: clamp(num(record.awayMs, 0), 0, 60_000),
    outOfFocusMs: clamp(num(record.outOfFocusMs, 0), 0, 24 * 60 * 60_000),
    streakMinutes: Math.round(clamp(num(record.streakMinutes, 0), 0, 1_000_000)),
    bestStreakMinutes: Math.round(
      clamp(num(record.bestStreakMinutes, 0), 0, 1_000_000),
    ),
    monster: readMonster(record.monster, floor),
    floor,
    defeated: Math.round(clamp(num(record.defeated, 0), 0, 1_000_000)),
    combo: Math.round(clamp(num(record.combo, 0), 0, 1_000_000)),
    engaged: record.engaged !== false,
    lastStrikeAt: num(record.lastStrikeAt, now),
    lastMonsterHitAt: num(record.lastMonsterHitAt, now),
    updatedAt: num(record.updatedAt, now),
    daily: {
      day: Math.round(num(daily.day, base.daily.day)),
      inRangeMs: clamp(num(daily.inRangeMs, 0), 0, 24 * 60 * 60_000),
      observedMs: clamp(num(daily.observedMs, 0), 0, 24 * 60 * 60_000),
      rewarded: daily.rewarded === true,
    },
    week: Array.isArray(record.week)
      ? record.week
          .filter((entry): entry is Record<string, unknown> =>
            Boolean(entry) && typeof entry === 'object',
          )
          .map((entry) => ({
            day: Math.round(num(entry.day, 0)),
            inRangeMs: clamp(num(entry.inRangeMs, 0), 0, 24 * 60 * 60_000),
            observedMs: clamp(num(entry.observedMs, 0), 0, 24 * 60 * 60_000),
          }))
          .slice(-7)
      : [],
    hour: {
      bucket: Math.round(num(hour.bucket, base.hour.bucket)),
      inRangeMs: clamp(num(hour.inRangeMs, 0), 0, 60 * 60_000),
      observedMs: clamp(num(hour.observedMs, 0), 0, 60 * 60_000),
    },
    history: Array.isArray(record.history)
      ? record.history
          .filter(
            (value): value is number =>
              typeof value === 'number' && Number.isFinite(value),
          )
          .map((value) => Math.round(clamp(value, 0, 100)))
          .slice(-24)
      : [],
    badges: Array.isArray(record.badges)
      ? record.badges
          .filter(
            (id): id is string =>
              typeof id === 'string' && id in BADGE_LABELS,
          )
          .slice(0, 12)
      : [],
    totals: {
      hits: Math.round(clamp(num(totals.hits, 0), 0, 1_000_000)),
      crits: Math.round(clamp(num(totals.crits, 0), 0, 1_000_000)),
      misses: Math.round(clamp(num(totals.misses, 0), 0, 1_000_000)),
      recoveries: Math.round(clamp(num(totals.recoveries, 0), 0, 1_000_000)),
      inRangeMs: spanMs('inRangeMs', 'minutesInRange'),
      observedMs: spanMs('observedMs', 'minutesObserved'),
    },
  }
}

export type HudSnapshot = {
  value: number | null
  slope: number
  unit: Unit
  zone: Zone
  mode: HeroMode
  level: number
  streak: number
  defeated: number
  floor: number
  monster: string
  monsterHp: number
  tir: number
  source: FeedSource
  at: number
}

export function hudFrom(state: GameState, settings: Settings, now: number): HudSnapshot {
  const observed = state.totals.observedMs
  return {
    value: state.reading ? state.reading.value : null,
    slope: state.reading ? state.reading.slope : 0,
    unit: settings.unit,
    zone: state.zone,
    mode: state.mode,
    level: state.level,
    streak: state.streakMinutes,
    defeated: state.defeated,
    floor: state.floor,
    monster: state.monster.name,
    monsterHp: state.monster.maxHp
      ? Math.round((state.monster.hp / state.monster.maxHp) * 100)
      : 0,
    tir: observed > 0 ? Math.round((state.totals.inRangeMs / observed) * 100) : 0,
    source: settings.source,
    at: now,
  }
}

export function parseHud(value: unknown): HudSnapshot | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.at !== 'number' || typeof record.level !== 'number') return null
  const zone = ZONES.includes(record.zone as Zone) ? (record.zone as Zone) : 'in-range'
  const mode = MODES.includes(record.mode as HeroMode) ? (record.mode as HeroMode) : 'focus'
  return {
    value: typeof record.value === 'number' && Number.isFinite(record.value) ? record.value : null,
    slope: clamp(num(record.slope, 0), -25, 25),
    unit: UNITS.includes(record.unit as Unit) ? (record.unit as Unit) : 'mgdl',
    zone,
    mode,
    level: Math.round(clamp(num(record.level, 1), 1, 999)),
    streak: Math.round(clamp(num(record.streak, 0), 0, 1e6)),
    defeated: Math.round(clamp(num(record.defeated, 0), 0, 1e6)),
    floor: Math.round(clamp(num(record.floor, 1), 1, 9999)),
    monster: typeof record.monster === 'string' ? record.monster : 'Gumdrop Slime',
    monsterHp: Math.round(clamp(num(record.monsterHp, 0), 0, 100)),
    tir: Math.round(clamp(num(record.tir, 0), 0, 100)),
    source: SOURCES.includes(record.source as FeedSource)
      ? (record.source as FeedSource)
      : 'demo',
    at: record.at,
  }
}
