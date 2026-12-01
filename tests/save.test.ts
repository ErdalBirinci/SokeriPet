import { describe, expect, test } from 'bun:test'
import { createInitialState, maxShieldFor } from '../lib/game/engine'
import {
  hudFrom,
  isNewerGame,
  parseAwayMark,
  parseGameState,
  parseHud,
  sanitizeSettings,
} from '../lib/game/save'
import { DEFAULT_SETTINGS } from '../lib/game/types'
import { BRIDGE_MESSAGE } from '../lib/game/bridge'

describe('sanitizeSettings', () => {
  test('falls back to defaults for junk', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings('nonsense')).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings({ targetLow: Number.NaN })).toEqual(DEFAULT_SETTINGS)
  })

  test('clamps a hostile target range and speed', () => {
    const settings = sanitizeSettings({
      source: 'satellite',
      unit: 'stone',
      targetLow: 10,
      targetHigh: 900,
      demoSpeed: 99_999,
    })
    expect(settings.source).toBe('demo')
    expect(settings.unit).toBe('mgdl')
    expect(settings.targetLow).toBe(50)
    expect(settings.targetHigh).toBe(300)
    expect(settings.demoSpeed).toBe(600)
  })

  test('keeps the range at least 20 mg/dL wide', () => {
    const settings = sanitizeSettings({ targetLow: 120, targetHigh: 130 })
    expect(settings.targetHigh - settings.targetLow).toBeGreaterThanOrEqual(20)
  })
})

describe('parseGameState', () => {
  test('rejects unknown save versions and junk', () => {
    expect(parseGameState(undefined)).toBeNull()
    expect(parseGameState({ version: 2 })).toBeNull()
    expect(parseGameState({ version: 1, level: 'many' })).not.toBeNull()
  })

  test('repairs impossible numbers from a tampered save', () => {
    const state = parseGameState({
      version: 1,
      level: 3,
      shield: 99_999,
      power: 999,
      xp: -50,
      streakMinutes: 12.7,
      monster: { kind: 'spaceship', hp: 9999, maxHp: 30 },
      totals: { inRangeMs: 30_000, observedMs: 60_000 },
    }, 0)
    expect(state).not.toBeNull()
    expect(state!.level).toBe(3)
    expect(state!.maxShield).toBe(maxShieldFor(3))
    expect(state!.shield).toBe(maxShieldFor(3))
    expect(state!.power).toBe(100)
    expect(state!.xp).toBe(0)
    expect(state!.streakMinutes).toBe(13)
    expect(state!.monster.hp).toBe(30)
    expect(state!.monster.kind).toBe('slime')
  })

  test('round-trips a real save', () => {
    const state = createInitialState(1000)
    const parsed = parseGameState(JSON.parse(JSON.stringify(state)), 1000)
    expect(parsed).toEqual(state)
  })

  test('reads totals saved under the old minutes names', () => {
    // Old saves wrote the same milliseconds as `minutesInRange` and
    // `minutesObserved`; a stored game kept across the update must not lose
    // its time-in-range totals.
    const state = parseGameState(
      {
        version: 1,
        totals: {
          minutesInRange: 30 * 60_000,
          minutesObserved: 60 * 60_000,
        },
      },
      0,
    )
    expect(state?.totals.inRangeMs).toBe(30 * 60_000)
    expect(state?.totals.observedMs).toBe(60 * 60_000)
  })

  test('the renamed totals win over the old names', () => {
    const state = parseGameState(
      {
        version: 1,
        totals: {
          inRangeMs: 10 * 60_000,
          observedMs: 20 * 60_000,
          minutesInRange: 999,
          minutesObserved: 999,
        },
      },
      0,
    )
    expect(state?.totals.inRangeMs).toBe(10 * 60_000)
    expect(state?.totals.observedMs).toBe(20 * 60_000)
  })

  test('the renamed totals survive a save and load', () => {
    const state = createInitialState(0)
    state.totals.inRangeMs = 30 * 60_000
    state.totals.observedMs = 60 * 60_000
    const parsed = parseGameState(JSON.parse(JSON.stringify(state)), 0)
    expect(parsed?.totals).toEqual(state.totals)
  })
})

describe('multi-panel adoption', () => {
  test('only a game written later replaces the one in memory', () => {
    const current = { ...createInitialState(100), updatedAt: 100 }
    expect(isNewerGame({ ...current, updatedAt: 150 }, current)).toBe(true)
    expect(isNewerGame({ ...current, updatedAt: 100 }, current)).toBe(false)
    expect(isNewerGame({ ...current, updatedAt: 50 }, current)).toBe(false)
  })
})

describe('away mark', () => {
  test('reads the renamed in-range field', () => {
    const mark = parseAwayMark({
      at: 5,
      level: 2,
      defeated: 3,
      inRangeMs: 700_000,
    })
    expect(mark).toEqual({ at: 5, level: 2, defeated: 3, inRangeMs: 700_000 })
  })

  test('still reads marks saved under the old minutes name', () => {
    // Old panels wrote the same milliseconds as `minutesInRange`; a mark kept
    // across the update must not look like a zero-length gap.
    const mark = parseAwayMark({
      at: 5,
      level: 2,
      defeated: 3,
      minutesInRange: 700_000,
    })
    expect(mark?.inRangeMs).toBe(700_000)
    expect(mark?.level).toBe(2)
  })

  test('rejects junk and defaults missing fields', () => {
    expect(parseAwayMark(null)).toBeNull()
    expect(parseAwayMark({ at: Number.NaN })).toBeNull()
    expect(parseAwayMark({ at: 5, level: 'many', inRangeMs: 'lots' })).toEqual({
      at: 5,
      level: 0,
      defeated: 0,
      inRangeMs: 0,
    })
  })
})

describe('hud snapshot', () => {
  test('summarizes progress for the popup and badge', () => {
    const state = createInitialState(0)
    state.totals.inRangeMs = 30 * 60_000
    state.totals.observedMs = 60 * 60_000
    state.defeated = 4
    state.level = 2
    state.reading = { value: 112, slope: 1.5, at: 0 }
    const hud = hudFrom(state, { ...DEFAULT_SETTINGS, unit: 'mmol' }, 5)
    expect(hud.value).toBe(112)
    expect(hud.slope).toBe(1.5)
    expect(hud.unit).toBe('mmol')
    expect(hud.tir).toBe(50)
    expect(hud.defeated).toBe(4)
    expect(hud.level).toBe(2)
    expect(hud.at).toBe(5)
  })

  test('parseHud rejects junk and repairs partial data', () => {
    expect(parseHud(null)).toBeNull()
    expect(parseHud({ at: 1 })).toBeNull()
    const hud = parseHud({ at: 10, level: 3, value: 130, unit: 'weird', tir: 500 })
    expect(hud?.unit).toBe('mgdl')
    expect(hud?.tir).toBe(100)
    expect(hud?.value).toBe(130)
  })

  test('the bridge message type is stable for integrators', () => {
    expect(BRIDGE_MESSAGE).toBe('sokeripet:reading')
  })
})
