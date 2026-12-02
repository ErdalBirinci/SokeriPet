export type Unit = 'mgdl' | 'mmol'
export type Zone = 'low' | 'in-range' | 'high'
export type HeroMode = 'focus' | 'hyper' | 'hypo'
export type FeedSource = 'demo' | 'bridge'
export type Connection = 'demo' | 'live' | 'stale'

/** A single glucose reading. Value is always stored in mg/dL. */
export type GlucoseSample = {
  value: number
  /** mg/dL per minute */
  slope: number
  /** epoch milliseconds on the game clock */
  at: number
}

export type Settings = {
  source: FeedSource
  unit: Unit
  targetLow: number
  targetHigh: number
  demoSeed: number
  /** how many game minutes pass per real second in demo mode */
  demoSpeed: number
  /** desktop notices for goals and badges; off unless the player opts in */
  notifications: boolean
  /** carry progress to other profiles through Chrome sync; opt-in only */
  sync: boolean
  /** the player's own Nightscout site, empty while the feed is not used */
  nightscoutUrl: string
  /** Nightscout API secret, kept only on this device; empty if public */
  nightscoutToken: string
}

export const DEFAULT_SETTINGS: Settings = {
  source: 'demo',
  unit: 'mgdl',
  targetLow: 70,
  targetHigh: 180,
  demoSeed: 7,
  demoSpeed: 60,
  notifications: false,
  sync: false,
  nightscoutUrl: '',
  nightscoutToken: '',
}

export type MonsterKind = 'slime' | 'bat' | 'wraith' | 'golem' | 'dragon'

export type MonsterState = {
  key: string
  name: string
  kind: MonsterKind
  hp: number
  maxHp: number
}

/** One finished real day of play, in the order the panel credits time. */
export type DayRecord = {
  /** UTC day index, the same key `daily.day` uses. */
  day: number
  inRangeMs: number
  observedMs: number
}

export type Totals = {
  hits: number
  crits: number
  misses: number
  recoveries: number
  /** total milliseconds spent inside the target range */
  inRangeMs: number
  /** total milliseconds with a trustworthy reading */
  observedMs: number
}

export type GameState = {
  version: 1
  level: number
  xp: number
  maxShield: number
  shield: number
  /** 0..100, one full gauge equals one strike */
  power: number
  mode: HeroMode
  zone: Zone
  reading: { value: number; slope: number; at: number } | null
  connection: Connection
  /** leftover in-range milliseconds toward the next charged minute */
  inRangeCarryMs: number
  /** leftover out-of-range milliseconds toward a broken streak */
  awayMs: number
  /** time spent outside the focus mode, used to size the comeback bonus */
  outOfFocusMs: number
  streakMinutes: number
  bestStreakMinutes: number
  monster: MonsterState
  floor: number
  defeated: number
  /** consecutive slays without a retreat */
  combo: number
  engaged: boolean
  lastStrikeAt: number
  lastMonsterHitAt: number
  updatedAt: number
  /** today's in-range time toward the daily goal, keyed by UTC day */
  daily: { day: number; inRangeMs: number; observedMs: number; rewarded: boolean }
  /** the last seven finished days, newest last, for the week recap */
  week: DayRecord[]
  /** running totals for the current hour, rolled into `history` */
  hour: { bucket: number; inRangeMs: number; observedMs: number }
  /** time-in-range percentage for each of the last 24 hours */
  history: number[]
  /** unlocked achievement ids */
  badges: string[]
  totals: Totals
}

export type GameEvent =
  | { kind: 'minutes'; minutes: number }
  | { kind: 'strike'; damage: number; crit: boolean }
  | { kind: 'miss' }
  | { kind: 'slain'; name: string; xp: number }
  | { kind: 'spawn'; name: string; monster: MonsterKind }
  | { kind: 'level'; level: number }
  | { kind: 'mode'; mode: HeroMode; previous: HeroMode }
  | { kind: 'recovery'; xp: number; minutes: number }
  | { kind: 'retreat' }
  | { kind: 'engage' }
  | { kind: 'goal'; xp: number }
  | { kind: 'badge'; id: string }
