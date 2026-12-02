import { MINUTE_MS, modeOf, zoneOf } from './glucose'
import type {
  DayRecord,
  GameEvent,
  GameState,
  GlucoseSample,
  MonsterKind,
  MonsterState,
  Settings,
} from './types'

/** Progress granted for every full minute spent inside the target range. */
export const POWER_PER_MINUTE = 25
export const SHIELD_PER_MINUTE = 12
export const POWER_MAX = 100
export const CRIT_CHANCE = 0.12
export const CRIT_MULTIPLIER = 1.75
export const HYPER_ACCURACY = 0.4
/** Monsters swing on this cadence; the shield is what keeps the fight going. */
export const MONSTER_STRIKE_MS = 30_000
/** Below this share of the shield the hero retreats and waits to re-engage. */
export const ENGAGE_SHIELD_FRACTION = 0.45
/** Readings older than this no longer count toward progress. */
export const STALE_MS = 12 * MINUTE_MS
/** A single tick can never credit more than this much time (tab wake-ups). */
export const MAX_TICK_MS = 4 * MINUTE_MS
/** In-range time that completes the daily goal. */
export const DAILY_GOAL_MS = 120 * MINUTE_MS
export const DAILY_GOAL_XP = 80
const HOUR_MS = 60 * MINUTE_MS
/** A real day of play: the daily goal's promise is keyed to it. */
export const DAY_MS = 24 * HOUR_MS
/** How many finished days the panel keeps for the week recap. */
export const WEEK_DAYS = 7

/** Every fifth floor is a boss: double health, double XP. */
export function isBossFloor(floor: number): boolean {
  return floor > 0 && Math.round(floor) % 5 === 0
}

export const BADGE_LABELS: Record<string, string> = {
  'first-slay': 'First foe',
  'ten-slays': 'Ten foes',
  'boss-slayer': 'Boss slayer',
  'hour-streak': 'One hour in range',
  'level-10': 'Level 10',
  'daily-goal': "Today's goal",
}

export function xpForNext(level: number): number {
  return 60 + level * 45
}

export function maxShieldFor(level: number): number {
  return 80 + level * 12
}

export function strikeDamage(level: number): number {
  return 18 + level * 5
}

export function monsterHp(floor: number): number {
  return 42 + floor * 16
}

export function monsterStrike(floor: number): number {
  return 3 + floor
}

const ROSTER: { key: string; name: string; kind: MonsterKind }[] = [
  { key: 'slime', name: 'Gumdrop Slime', kind: 'slime' },
  { key: 'bat', name: 'Licorice Bat', kind: 'bat' },
  { key: 'wraith', name: 'Caramel Wraith', kind: 'wraith' },
  { key: 'golem', name: 'Toffee Golem', kind: 'golem' },
  { key: 'dragon', name: 'Frosting Dragon', kind: 'dragon' },
]

export function monsterFor(floor: number): MonsterState {
  const depth = Math.max(1, Math.round(floor))
  const entry = ROSTER[(depth - 1) % ROSTER.length]!
  const boss = isBossFloor(depth)
  const hp = monsterHp(depth) * (boss ? 2 : 1)
  return {
    key: entry.key,
    name: boss ? `Elder ${entry.name}` : entry.name,
    kind: entry.kind,
    hp,
    maxHp: hp,
  }
}

/** Boss floors come in three flavours, cycling every fifth floor. */
export type BossTrait = 'armored' | 'swift' | 'cursed'

export const BOSS_TRAITS: BossTrait[] = ['armored', 'swift', 'cursed']

export const BOSS_TRAIT_LABELS: Record<BossTrait, string> = {
  armored: 'Armored',
  swift: 'Swift',
  cursed: 'Cursed',
}

/** The trait an Elder carries, or null on an ordinary floor. */
export function bossTrait(floor: number): BossTrait | null {
  if (!isBossFloor(floor)) return null
  const elder = Math.floor(Math.max(1, Math.round(floor)) / 5)
  return BOSS_TRAITS[(elder - 1) % BOSS_TRAITS.length]!
}

/** Swift Elders swing faster than the usual cadence. */
export function monsterCadenceMs(floor: number): number {
  const cadence = MONSTER_STRIKE_MS
  return bossTrait(floor) === 'swift'
    ? Math.round(cadence * (2 / 3))
    : cadence
}

/** Armored Elders hit harder; everything else swings at the base rate. */
export function monsterSwing(floor: number): number {
  const base = monsterStrike(floor)
  return bossTrait(floor) === 'armored' ? Math.ceil(base * 1.5) : base
}

/** Cursed Elders take more from every strike, so they fall faster. */
export function heroStrike(level: number, floor: number): number {
  const damage = strikeDamage(level)
  return bossTrait(floor) === 'cursed' ? damage * 1.25 : damage
}

/** The five crests the knight earns as it levels up. */
export function crestFor(level: number): number {
  return Math.max(0, Math.min(4, Math.floor((Math.round(level) - 1) / 5)))
}

/** Time in range for one finished day, or null when it was never observed. */
export function dayTir(record: DayRecord): number | null {
  if (record.observedMs <= 0) return null
  return Math.round(Math.min(1, record.inRangeMs / record.observedMs) * 100)
}

/** The week's average time in range and its best finished day. */
export function weekRecap(state: GameState): {
  tir: number | null
  best: DayRecord | null
} {
  const days = state.week.filter((record) => record.observedMs > 0)
  if (days.length === 0) return { tir: null, best: null }
  let inRangeMs = 0
  let observedMs = 0
  let best = days[0]!
  for (const record of days) {
    inRangeMs += record.inRangeMs
    observedMs += record.observedMs
    if (
      (dayTir(record) ?? -1) > (dayTir(best) ?? -1)
    ) {
      best = record
    }
  }
  return {
    tir: observedMs > 0 ? Math.round((inRangeMs / observedMs) * 100) : null,
    best,
  }
}

export function createInitialState(now = 0): GameState {
  const maxShield = maxShieldFor(1)
  return {
    version: 1,
    level: 1,
    xp: 0,
    maxShield,
    shield: Math.round(maxShield * 0.6),
    power: 0,
    mode: 'focus',
    zone: 'in-range',
    reading: null,
    connection: 'demo',
    inRangeCarryMs: 0,
    awayMs: 0,
    outOfFocusMs: 0,
    streakMinutes: 0,
    bestStreakMinutes: 0,
    monster: monsterFor(1),
    floor: 1,
    defeated: 0,
    combo: 0,
    engaged: true,
    lastStrikeAt: now,
    lastMonsterHitAt: now,
    updatedAt: now,
    daily: {
      day: Math.floor(now / DAY_MS),
      inRangeMs: 0,
      observedMs: 0,
      rewarded: false,
    },
    week: [],
    hour: { bucket: Math.floor(now / HOUR_MS), inRangeMs: 0, observedMs: 0 },
    history: [],
    badges: [],
    totals: {
      hits: 0,
      crits: 0,
      misses: 0,
      recoveries: 0,
      inRangeMs: 0,
      observedMs: 0,
    },
  }
}

export type StepInput = {
  /** Current game clock in milliseconds. */
  now: number
  /**
   * Real wall clock in milliseconds. The daily goal is a real-day promise, so
   * the demo clock racing through game days must not roll it over. Falls back
   * to `now` when no real clock is supplied (tests, old callers).
   */
  wallNow?: number
  sample: GlucoseSample | null
  settings: Settings
  random?: () => number
}

export type StepResult = { state: GameState; events: GameEvent[] }

function levelUp(state: GameState, events: GameEvent[]): void {
  let guard = 0
  while (state.xp >= xpForNext(state.level) && guard++ < 50) {
    state.xp -= xpForNext(state.level)
    state.level += 1
    state.maxShield = maxShieldFor(state.level)
    events.push({ kind: 'level', level: state.level })
  }
  state.shield = Math.min(state.shield, state.maxShield)
}

/** Unlocks a badge once and reports it, so the panel can celebrate it. */
function award(state: GameState, id: string, events: GameEvent[]): void {
  if (state.badges.includes(id)) return
  state.badges.push(id)
  events.push({ kind: 'badge', id })
}

/**
 * Advance the game. Pure: the input state is never mutated, so the caller can
 * keep snapshots and tests can assert exact outcomes.
 */
export function step(state: GameState, input: StepInput): StepResult {
  const random = input.random ?? Math.random
  const events: GameEvent[] = []
  const next: GameState = {
    ...state,
    monster: { ...state.monster },
    totals: { ...state.totals },
    daily: { ...state.daily },
    hour: { ...state.hour },
    history: [...state.history],
    badges: [...state.badges],
  }

  const dt = Math.max(0, Math.min(MAX_TICK_MS, input.now - state.updatedAt))
  next.updatedAt = input.now

  // Roll the finished hour into the 24-hour history and start a new day.
  const bucket = Math.floor(input.now / HOUR_MS)
  if (bucket !== next.hour.bucket) {
    if (next.hour.observedMs > 0) {
      next.history.push(
        Math.round((next.hour.inRangeMs / next.hour.observedMs) * 100),
      )
      if (next.history.length > 24) next.history.shift()
    }
    next.hour = { bucket, inRangeMs: 0, observedMs: 0 }
  }
  const day = Math.floor((input.wallNow ?? input.now) / DAY_MS)
  if (day !== next.daily.day) {
    // Close the finished day into the week before today starts over, so the
    // recap describes days that actually happened.
    if (next.daily.observedMs > 0 || next.daily.inRangeMs > 0) {
      next.week.push({
        day: next.daily.day,
        inRangeMs: next.daily.inRangeMs,
        observedMs: next.daily.observedMs,
      })
      while (next.week.length > WEEK_DAYS) next.week.shift()
    }
    next.daily = { day, inRangeMs: 0, observedMs: 0, rewarded: false }
  }

  const sample = input.sample
  const fresh =
    !!sample &&
    Number.isFinite(sample.value) &&
    Number.isFinite(sample.slope) &&
    sample.value > 0 &&
    sample.at <= input.now + MINUTE_MS &&
    input.now - sample.at <= STALE_MS

  const previousMode = state.mode

  if (fresh && sample) {
    next.reading = { value: sample.value, slope: sample.slope, at: sample.at }
    next.zone = zoneOf(
      sample.value,
      input.settings.targetLow,
      input.settings.targetHigh,
    )
    next.connection = input.settings.source === 'demo' ? 'demo' : 'live'
  } else {
    next.connection = 'stale'
  }

  next.mode = next.reading ? modeOf(next.zone, next.reading.slope) : 'focus'

  const inRange = next.zone === 'in-range'
  if (fresh) {
    next.totals.observedMs += dt
    next.hour.observedMs += dt
    next.daily.observedMs += dt
    if (inRange) {
      next.totals.inRangeMs += dt
      next.inRangeCarryMs += dt
      next.hour.inRangeMs += dt
      next.daily.inRangeMs += dt
      if (!next.daily.rewarded && next.daily.inRangeMs >= DAILY_GOAL_MS) {
        next.daily.rewarded = true
        next.xp += DAILY_GOAL_XP
        events.push({ kind: 'goal', xp: DAILY_GOAL_XP })
        award(next, 'daily-goal', events)
      }
    } else {
      next.awayMs += dt
      if (next.awayMs >= MINUTE_MS) {
        next.awayMs -= MINUTE_MS
        next.streakMinutes = 0
      }
    }
  } else if (dt > 0) {
    // No trustworthy reading: the pet simply waits. Nothing is lost.
    next.awayMs += dt
  }

  const earned = Math.floor(next.inRangeCarryMs / MINUTE_MS)
  if (earned > 0) {
    next.inRangeCarryMs -= earned * MINUTE_MS
    next.power = Math.min(POWER_MAX, next.power + earned * POWER_PER_MINUTE)
    next.shield = Math.min(
      next.maxShield,
      next.shield + earned * SHIELD_PER_MINUTE,
    )
    next.streakMinutes += earned
    next.bestStreakMinutes = Math.max(
      next.bestStreakMinutes,
      next.streakMinutes,
    )
    if (next.streakMinutes >= 60) award(next, 'hour-streak', events)
    next.awayMs = 0
    events.push({ kind: 'minutes', minutes: earned })
  }

  // Comeback bonus: returning to focus is rewarded, never punished.
  if (fresh) {
    if (next.mode === 'focus') {
      if (previousMode !== 'focus') {
        const minutes = Math.floor(state.outOfFocusMs / MINUTE_MS)
        const xp = 12 + Math.min(40, minutes * 4)
        next.xp += xp
        next.shield = Math.min(
          next.maxShield,
          next.shield + Math.round(next.maxShield * 0.35),
        )
        next.totals.recoveries += 1
        next.outOfFocusMs = 0
        events.push({ kind: 'recovery', xp, minutes })
      } else {
        next.outOfFocusMs = 0
      }
    } else {
      next.outOfFocusMs = state.outOfFocusMs + dt
    }
  }

  // --- battle -------------------------------------------------------------
  if (!next.engaged) {
    if (
      next.mode !== 'hypo' &&
      next.shield >= Math.round(next.maxShield * ENGAGE_SHIELD_FRACTION)
    ) {
      next.engaged = true
      next.lastMonsterHitAt = input.now
      events.push({ kind: 'engage' })
    }
  } else if (fresh && next.mode !== 'hypo') {
    // Elders change the fight: swift ones swing sooner, armored ones hit
    // harder. Ordinary floors use the base cadence and swing.
    const cadence = monsterCadenceMs(next.floor)
    const swing = monsterSwing(next.floor)
    if (input.now - next.lastMonsterHitAt > cadence * 4) {
      next.lastMonsterHitAt = input.now
    }
    let guard = 0
    while (input.now - next.lastMonsterHitAt >= cadence && guard++ < 12) {
      next.lastMonsterHitAt += cadence
      next.shield = Math.max(0, next.shield - swing)
      if (next.shield === 0) {
        next.engaged = false
        next.combo = 0
        events.push({ kind: 'retreat' })
        break
      }
    }
  }

  if (
    next.engaged &&
    next.monster.hp > 0 &&
    next.power >= POWER_MAX &&
    next.mode !== 'hypo'
  ) {
    next.power -= POWER_MAX
    next.lastStrikeAt = input.now
    const missed = next.mode === 'hyper' && random() > HYPER_ACCURACY
    if (missed) {
      next.totals.misses += 1
      events.push({ kind: 'miss' })
    } else {
      const crit = random() < CRIT_CHANCE
      const comboMultiplier = 1 + Math.min(0.4, next.combo * 0.05)
      const damage = Math.round(
        heroStrike(next.level, next.floor) *
          (crit ? CRIT_MULTIPLIER : 1) *
          comboMultiplier,
      )
      next.monster.hp = Math.max(0, next.monster.hp - damage)
      next.totals.hits += 1
      if (crit) next.totals.crits += 1
      events.push({ kind: 'strike', damage, crit })

      if (next.monster.hp === 0) {
        const xp = (30 + next.floor * 6) * (isBossFloor(next.floor) ? 2 : 1)
        next.xp += xp
        next.defeated += 1
        next.combo += 1
        award(next, 'first-slay', events)
        if (next.defeated >= 10) award(next, 'ten-slays', events)
        if (isBossFloor(next.floor)) award(next, 'boss-slayer', events)
        events.push({ kind: 'slain', name: next.monster.name, xp })
        next.floor += 1
        next.monster = monsterFor(next.floor)
        events.push({
          kind: 'spawn',
          name: next.monster.name,
          monster: next.monster.kind,
        })
      }
    }
  }

  levelUp(next, events)
  if (next.level >= 10) award(next, 'level-10', events)

  if (fresh && next.mode !== previousMode) {
    events.push({ kind: 'mode', mode: next.mode, previous: previousMode })
  }

  return { state: next, events }
}
