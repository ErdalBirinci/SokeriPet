import { describe, expect, test } from 'bun:test'
import {
  createInitialState,
  maxShieldFor,
  monsterFor,
} from '../lib/game/engine'
import {
  adoptProgress,
  aheadOf,
  parseProgress,
  progressOf,
  type Progress,
} from '../lib/game/sync'

const now = 1_700_000_000_000

describe('progress sync', () => {
  test('only progress leaves the device, never a reading or the fight', () => {
    const state = createInitialState(now)
    const progress = progressOf(state, now)
    expect(progress.savedAt).toBe(now)
    expect(progress.level).toBe(1)
    expect(Object.keys(progress).sort()).toEqual([
      'badges',
      'bestStreakMinutes',
      'defeated',
      'floor',
      'level',
      'savedAt',
      'totals',
      'xp',
    ])
    expect(Object.keys(progress)).not.toContain('reading')
    expect(Object.keys(progress)).not.toContain('daily')
  })

  test('synced progress is untrusted and repaired', () => {
    expect(parseProgress(undefined)).toBeNull()
    expect(parseProgress({ level: 2 })).toBeNull()
    const parsed = parseProgress({
      savedAt: now,
      level: 'many',
      xp: -5,
      floor: 99_999,
      defeated: 4,
      badges: ['first-slay', 7, 'unknown'],
      totals: { hits: 12, inRangeMs: -1 },
    })
    expect(parsed?.level).toBe(1)
    expect(parsed?.xp).toBe(0)
    expect(parsed?.floor).toBe(9999)
    expect(parsed?.badges).toEqual(['first-slay', 'unknown'])
    expect(parsed?.totals.hits).toBe(12)
    expect(parsed?.totals.inRangeMs).toBe(0)
  })

  test('the further profile wins, the closer one never overwrites it', () => {
    const local = createInitialState(now)
    const level = parseProgress({ savedAt: now, level: 2, xp: 0 })!
    const xp = parseProgress({ savedAt: now, level: 1, xp: 40 })!
    expect(aheadOf(level, local)).toBe(true)
    expect(aheadOf(xp, local)).toBe(true)
    expect(aheadOf(parseProgress({ savedAt: now, level: 1, xp: 0 })!, local)).toBe(
      false,
    )

    const ahead = createInitialState(now)
    ahead.level = 3
    ahead.xp = 10
    expect(aheadOf(parseProgress({ savedAt: now, level: 3, xp: 5 })!, ahead)).toBe(
      false,
    )
  })

  test('adopting keeps this device\'s clock, reading and streaks', () => {
    const local = createInitialState(now)
    local.streakMinutes = 12
    local.reading = { value: 112, slope: 0, at: now }
    local.daily = { day: 3, inRangeMs: 60_000, observedMs: 120_000, rewarded: false }

    const remote: Progress = {
      savedAt: now + 1_000,
      level: 4,
      xp: 30,
      floor: 6,
      defeated: 5,
      bestStreakMinutes: 200,
      badges: ['first-slay', 'level-10'],
      totals: {
        hits: 40,
        crits: 3,
        misses: 2,
        recoveries: 1,
        inRangeMs: 600_000,
        observedMs: 900_000,
      },
    }
    const merged = adoptProgress(local, remote)

    expect(merged.level).toBe(4)
    expect(merged.maxShield).toBe(maxShieldFor(4))
    expect(merged.xp).toBe(30)
    expect(merged.floor).toBe(6)
    expect(merged.monster).toEqual(monsterFor(6))
    expect(merged.shield).toBe(maxShieldFor(4))
    expect(merged.defeated).toBe(5)
    expect(merged.badges).toEqual(['first-slay', 'level-10'])
    expect(merged.bestStreakMinutes).toBe(200)
    expect(merged.totals).toEqual(remote.totals)

    // The local clock, reading, streaks and goal stay where they were.
    expect(merged.updatedAt).toBe(local.updatedAt)
    expect(merged.reading).toEqual(local.reading)
    expect(merged.daily).toEqual(local.daily)
    expect(merged.streakMinutes).toBe(12)
    expect(merged.hour).toEqual(local.hour)
    expect(merged.history).toEqual(local.history)
  })

  test('adopting never lowers anything the local profile earned', () => {
    const local = createInitialState(now)
    local.level = 6
    local.xp = 90
    local.defeated = 12
    local.badges = ['first-slay', 'ten-slays', 'boss-slayer']
    local.bestStreakMinutes = 400

    const behind = adoptProgress(local, {
      savedAt: now,
      level: 2,
      xp: 5,
      floor: 2,
      defeated: 1,
      bestStreakMinutes: 10,
      badges: ['hour-streak'],
      totals: {
        hits: 3,
        crits: 0,
        misses: 0,
        recoveries: 0,
        inRangeMs: 60_000,
        observedMs: 120_000,
      },
    })

    expect(behind.level).toBe(6)
    expect(behind.xp).toBe(90)
    expect(behind.defeated).toBe(12)
    expect(behind.floor).toBe(2)
    expect(behind.bestStreakMinutes).toBe(400)
    expect(behind.badges).toContain('boss-slayer')
    expect(behind.badges).toContain('hour-streak')
    expect(behind.badges.length).toBe(4)
  })
})
