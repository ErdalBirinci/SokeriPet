import { describe, expect, test } from 'bun:test'
import {
  BADGE_LABELS,
  BOSS_TRAIT_LABELS,
  BOSS_TRAITS,
  DAILY_GOAL_XP,
  DAY_MS,
  MAX_TICK_MS,
  POWER_MAX,
  WEEK_DAYS,
  bossTrait,
  createInitialState,
  crestFor,
  dayTir,
  heroStrike,
  isBossFloor,
  monsterCadenceMs,
  monsterFor,
  monsterHp,
  monsterStrike,
  monsterSwing,
  maxShieldFor,
  step,
  strikeDamage,
  weekRecap,
  xpForNext,
} from '../lib/game/engine'
import { DEFAULT_SETTINGS } from '../lib/game/types'
import type {
  DayRecord,
  GameState,
  GlucoseSample,
  Settings,
} from '../lib/game/types'

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  source: 'demo',
  targetLow: 70,
  targetHigh: 180,
}
const DAY = 24 * 60 * 60_000

function reading(value: number, slope: number, at: number): GlucoseSample {
  return { value, slope, at }
}

function ready(now: number, patch: Partial<GameState> = {}): GameState {
  return { ...createInitialState(now), updatedAt: now, ...patch }
}

describe('balance helpers', () => {
  test('the first levels follow the documented curve', () => {
    expect(maxShieldFor(1)).toBe(92)
    expect(maxShieldFor(2)).toBe(104)
    expect(xpForNext(1)).toBe(105)
    expect(strikeDamage(1)).toBe(23)
    expect(monsterHp(1)).toBe(58)
    expect(monsterStrike(1)).toBe(4)
  })

  test('floors cycle through the monster roster', () => {
    expect(monsterFor(1).name).toBe('Gumdrop Slime')
    expect(monsterFor(6).name).toBe('Gumdrop Slime')
    expect(monsterFor(6).maxHp).toBeGreaterThan(monsterFor(1).maxHp)
  })

  test('every fifth floor is a boss with double health', () => {
    expect(isBossFloor(5)).toBe(true)
    expect(isBossFloor(6)).toBe(false)
    expect(monsterFor(5).name).toBe('Elder Frosting Dragon')
    expect(monsterFor(5).maxHp).toBe(monsterHp(5) * 2)
    expect(monsterFor(5).hp).toBe(monsterFor(5).maxHp)
  })
})

describe('in-range rewards', () => {
  test('one in-range minute charges power and shield', () => {
    const start = ready(0)
    const { state, events } = step(start, {
      now: 60_000,
      sample: reading(110, 0.5, 60_000),
      settings,
    })
    expect(state.power).toBe(25)
    expect(state.streakMinutes).toBe(1)
    expect(state.totals.inRangeMs).toBe(60_000)
    expect(state.inRangeCarryMs).toBe(0)
    // +12 from the minute, -8 from two monster swings (one per 30s).
    expect(state.shield).toBe(59)
    expect(events.map((event) => event.kind)).toContain('minutes')
  })

  test('out-of-range time grants nothing and breaks the streak', () => {
    const start = ready(0, { streakMinutes: 5 })
    const { state } = step(start, {
      now: 60_000,
      sample: reading(210, 0, 60_000),
      settings,
    })
    expect(state.power).toBe(0)
    expect(state.streakMinutes).toBe(0)
    expect(state.awayMs).toBe(0)
    expect(state.streakMinutes).toBe(0)
  })

  test('a single tick never credits more than the safety cap', () => {
    const start = ready(0)
    const { state } = step(start, {
      now: 10 * 60_000,
      sample: reading(110, 0, 10 * 60_000),
      settings,
    })
    expect(MAX_TICK_MS).toBe(4 * 60_000)
    expect(state.totals.inRangeMs).toBe(MAX_TICK_MS)
    expect(state.shield).toBe(maxShieldFor(1))
    // Four charged minutes fill the gauge, so the knight strikes right away.
    expect(state.power).toBe(0)
    expect(state.totals.hits).toBe(1)
  })

  test('stale readings stop progress instead of punishing it', () => {
    const start = ready(20 * 60_000, { shield: 50 })
    const { state, events } = step(start, {
      now: 20 * 60_000,
      sample: reading(110, 0, 0),
      settings,
    })
    expect(state.connection).toBe('stale')
    expect(state.power).toBe(0)
    expect(state.shield).toBe(50)
    expect(events).toHaveLength(0)
  })

  test('stepping never mutates the state it was given', () => {
    const start = ready(0)
    step(start, {
      now: 60_000,
      sample: reading(110, 0, 60_000),
      settings,
    })
    expect(start.power).toBe(0)
    expect(start.updatedAt).toBe(0)
  })
})

describe('daily goal and badges', () => {
  test('two in-range hours pay the daily goal once', () => {
    let state = ready(0)
    const kinds: string[] = []
    for (let minute = 1; minute <= 180; minute++) {
      const at = minute * 60_000
      const result = step(state, {
        now: at,
        sample: reading(110, 0, at),
        settings,
        random: () => 0.5,
      })
      state = result.state
      kinds.push(...result.events.map((event) => event.kind))
    }
    expect(kinds.filter((kind) => kind === 'goal')).toHaveLength(1)
    expect(state.daily.rewarded).toBe(true)
    expect(state.badges).toContain('daily-goal')
    expect(state.badges).toContain('hour-streak')
    expect(state.badges).toContain('first-slay')
  })

  test('a new day resets the goal', () => {
    const start = ready(0, {
      daily: {
        day: 0,
        inRangeMs: 120 * 60_000,
        observedMs: 180 * 60_000,
        rewarded: true,
      },
    })
    const result = step(start, {
      now: DAY + 60_000,
      sample: reading(110, 0, DAY + 60_000),
      settings,
    })
    expect(result.state.daily.day).toBe(1)
    // A single tick credits at most MAX_TICK_MS of the new day.
    expect(result.state.daily.inRangeMs).toBe(MAX_TICK_MS)
    expect(result.state.daily.rewarded).toBe(false)
    expect(result.state.xp).toBeLessThan(DAILY_GOAL_XP)
  })

  test('the sped-up demo clock cannot roll the daily goal over', () => {
    // Demo runs the game clock far faster than the wall clock. Four game days
    // pass here while only four real minutes go by, so the goal must keep the
    // real day and must not pay out again.
    let state = createInitialState(DAY)
    let goals = 0
    for (let i = 1; i <= 4; i += 1) {
      const at = DAY + i * DAY
      const result = step(state, {
        now: at,
        wallNow: DAY + i * 60_000,
        sample: reading(110, 0, at),
        settings,
        random: () => 0.5,
      })
      state = result.state
      goals += result.events.filter((event) => event.kind === 'goal').length
    }
    expect(state.daily.day).toBe(1)
    expect(goals).toBe(0)

    // A real new day still resets the goal.
    const tomorrow = step(state, {
      now: DAY + 4 * DAY,
      wallNow: 2 * DAY,
      sample: reading(110, 0, DAY + 4 * DAY),
      settings,
      random: () => 0.5,
    })
    expect(tomorrow.state.daily.day).toBe(2)
    expect(tomorrow.state.daily.rewarded).toBe(false)
  })

  test('the hourly history keeps the last 24 hours', () => {
    let state = ready(0)
    for (let hour = 1; hour <= 26; hour++) {
      const at = hour * 60 * 60_000
      state = step(state, {
        now: at,
        sample: reading(110, 0, at),
        settings,
      }).state
    }
    expect(state.history.length).toBe(24)
    expect(state.history.every((value) => value >= 0 && value <= 100)).toBe(true)
  })

  test('badge labels cover every id the engine can unlock', () => {
    expect(typeof BADGE_LABELS['first-slay']).toBe('string')
    expect(typeof BADGE_LABELS['boss-slayer']).toBe('string')
  })
})

describe('hero modes', () => {
  test('hypo sleep blocks attacks and keeps the gauge charged', () => {
    const start = ready(1000, {
      power: POWER_MAX,
      shield: 90,
      monster: { ...monsterFor(1), hp: 20 },
    })
    const { state, events } = step(start, {
      now: 1000,
      sample: reading(60, -1, 1000),
      settings,
    })
    expect(state.mode).toBe('hypo')
    expect(state.power).toBe(POWER_MAX)
    expect(state.shield).toBe(90)
    expect(events.some((event) => event.kind === 'strike')).toBe(false)
    expect(events.some((event) => event.kind === 'miss')).toBe(false)
  })

  test('hyper warrior misses with the documented accuracy', () => {
    const start = ready(1000, {
      power: POWER_MAX,
      monster: { ...monsterFor(1) },
    })
    const missed = step(start, {
      now: 1000,
      sample: reading(200, 4, 1000),
      settings,
      random: () => 0.9,
    })
    expect(missed.state.mode).toBe('hyper')
    expect(missed.state.totals.misses).toBe(1)
    expect(missed.state.monster.hp).toBe(58)
    expect(missed.events.map((event) => event.kind)).toContain('miss')

    const landed = step(start, {
      now: 1000,
      sample: reading(200, 4, 1000),
      settings,
      random: () => 0.2,
    })
    expect(landed.state.monster.hp).toBe(35)
    expect(landed.state.totals.hits).toBe(1)
  })

  test('returning to focus pays a comeback bonus sized by the time away', () => {
    const start = ready(1000, {
      mode: 'hypo',
      zone: 'low',
      outOfFocusMs: 5 * 60_000,
      shield: 55,
    })
    const { state, events } = step(start, {
      now: 2000,
      sample: reading(120, 0, 2000),
      settings,
    })
    expect(state.mode).toBe('focus')
    expect(state.totals.recoveries).toBe(1)
    expect(state.xp).toBe(32)
    expect(state.shield).toBe(87)
    expect(state.outOfFocusMs).toBe(0)
    const recovery = events.find((event) => event.kind === 'recovery')
    expect(recovery).toEqual({ kind: 'recovery', xp: 32, minutes: 5 })
  })
})

describe('battle', () => {
  test('a killing blow spawns the next floor and awards XP', () => {
    const start = ready(1000, {
      power: POWER_MAX,
      monster: { ...monsterFor(1), hp: 10 },
    })
    const { state, events } = step(start, {
      now: 1000,
      sample: reading(120, 0, 1000),
      settings,
      random: () => 0.5,
    })
    expect(state.defeated).toBe(1)
    expect(state.floor).toBe(2)
    expect(state.monster.name).toBe('Licorice Bat')
    expect(state.monster.hp).toBe(state.monster.maxHp)
    expect(state.xp).toBe(36)
    expect(state.combo).toBe(1)
    expect(state.power).toBe(0)
    expect(events.map((event) => event.kind)).toEqual(
      expect.arrayContaining(['strike', 'slain', 'spawn']),
    )
  })

  test('enough XP levels the knight up and raises the shield ceiling', () => {
    const start = ready(1000, {
      power: POWER_MAX,
      xp: 100,
      monster: { ...monsterFor(1), hp: 5 },
    })
    const { state, events } = step(start, {
      now: 1000,
      sample: reading(120, 0, 1000),
      settings,
      random: () => 0.5,
    })
    expect(state.level).toBe(2)
    expect(state.xp).toBe(31)
    expect(state.maxShield).toBe(maxShieldFor(2))
    expect(events).toContainEqual({ kind: 'level', level: 2 })
  })

  test('a broken shield retreats, then re-engages once rebuilt', () => {
    const start = ready(0, { shield: 4, engaged: true })
    const broken = step(start, {
      now: 30_000,
      sample: reading(110, 0, 30_000),
      settings,
    })
    expect(broken.state.shield).toBe(0)
    expect(broken.state.engaged).toBe(false)
    expect(broken.events).toContainEqual({ kind: 'retreat' })

    const rebuilt = step(broken.state, {
      now: 270_000,
      sample: reading(110, 0, 270_000),
      settings,
    })
    expect(rebuilt.state.shield).toBeGreaterThanOrEqual(
      Math.round(maxShieldFor(1) * 0.45),
    )
    expect(rebuilt.state.engaged).toBe(true)
    expect(rebuilt.events).toContainEqual({ kind: 'engage' })
  })

  test('the monster re-engages on its own cadence while the hero holds range', () => {
    const start = ready(0, { shield: 80 })
    const { state } = step(start, {
      now: 90_000,
      sample: reading(110, 0, 90_000),
      settings,
    })
    // 3 swings at 30s each, one in-range minute (+12 shield).
    expect(state.shield).toBe(80 + 12 - 3 * monsterStrike(1))
  })
})

describe('the week of finished days', () => {
  test('a finished day rolls into the week before today restarts', () => {
    const start = ready(0, {
      daily: {
        day: 0,
        inRangeMs: 120 * 60_000,
        observedMs: 180 * 60_000,
        rewarded: true,
      },
    })
    const result = step(start, {
      now: DAY_MS + 60_000,
      wallNow: DAY_MS + 60_000,
      sample: reading(110, 0, DAY_MS + 60_000),
      settings,
    })
    expect(result.state.week).toEqual([
      { day: 0, inRangeMs: 120 * 60_000, observedMs: 180 * 60_000 },
    ])
    expect(result.state.daily.day).toBe(1)
    expect(result.state.daily.inRangeMs).toBe(MAX_TICK_MS)
    expect(result.state.daily.observedMs).toBe(MAX_TICK_MS)
  })

  test('the week keeps only the last seven days', () => {
    const week: DayRecord[] = Array.from({ length: WEEK_DAYS }, (_, day) => ({
      day,
      inRangeMs: 60 * 60_000,
      observedMs: 60 * 60_000,
    }))
    const start = ready(6 * DAY_MS, {
      week,
      daily: {
        day: 6,
        inRangeMs: 60 * 60_000,
        observedMs: 60 * 60_000,
        rewarded: false,
      },
    })
    const result = step(start, {
      now: 7 * DAY_MS + 60_000,
      wallNow: 7 * DAY_MS + 60_000,
      sample: reading(110, 0, 7 * DAY_MS + 60_000),
      settings,
    })
    expect(result.state.week).toHaveLength(WEEK_DAYS)
    expect(result.state.week[0]?.day).toBe(1)
    expect(result.state.week.at(-1)?.day).toBe(6)
  })

  test('the recap averages finished days and names the best one', () => {
    const start = ready(0, {
      week: [
        { day: 0, inRangeMs: 60 * 60_000, observedMs: 120 * 60_000 },
        { day: 1, inRangeMs: 90 * 60_000, observedMs: 100 * 60_000 },
        { day: 2, inRangeMs: 0, observedMs: 0 },
      ],
    })
    expect(dayTir(start.week[0]!)).toBe(50)
    expect(dayTir(start.week[1]!)).toBe(90)
    expect(dayTir(start.week[2]!)).toBeNull()

    const recap = weekRecap(start)
    expect(recap.tir).toBe(68)
    expect(recap.best?.day).toBe(1)
    expect(weekRecap(ready(0))).toEqual({ tir: null, best: null })
  })
})

describe('elder traits and crests', () => {
  test('every fifth floor cycles through the three elder traits', () => {
    expect(bossTrait(1)).toBeNull()
    expect(bossTrait(4)).toBeNull()
    expect(bossTrait(5)).toBe('armored')
    expect(bossTrait(10)).toBe('swift')
    expect(bossTrait(15)).toBe('cursed')
    expect(bossTrait(20)).toBe('armored')
    expect(BOSS_TRAITS).toEqual(['armored', 'swift', 'cursed'])
    expect(BOSS_TRAIT_LABELS.swift).toBe('Swift')
  })

  test('swift elders swing sooner, armored ones hit harder', () => {
    expect(monsterCadenceMs(10)).toBeLessThan(monsterCadenceMs(15))
    expect(monsterCadenceMs(1)).toBe(monsterCadenceMs(1))
    expect(monsterSwing(5)).toBeGreaterThan(monsterStrike(5))
    expect(monsterSwing(1)).toBe(monsterStrike(1))
  })

  test('a swift elder really swings three times in seventy seconds', () => {
    const maxShield = maxShieldFor(50)
    const start = ready(0, {
      shield: 600,
      maxShield,
      floor: 10,
      monster: monsterFor(10),
      engaged: true,
    })
    const { state } = step(start, {
      now: 70_000,
      sample: reading(110, 0, 70_000),
      settings,
    })
    expect(state.shield).toBe(600 + 12 - 3 * monsterSwing(10))
  })

  test('cursed elders take more from every strike', () => {
    expect(heroStrike(1, 15)).toBeGreaterThan(strikeDamage(1))
    expect(heroStrike(1, 1)).toBe(strikeDamage(1))
  })

  test('a crest unlocks every five levels', () => {
    expect([1, 3, 5].map(crestFor)).toEqual([0, 0, 0])
    expect([6, 11, 16, 21, 40].map(crestFor)).toEqual([1, 2, 3, 4, 4])
  })
})
