import { describe, expect, test } from 'bun:test'
import {
  MAX_CATCH_UP_MS,
  RESUME_CAP_MS,
  advance,
  resume,
} from '../lib/game/advance'
import { feedClockNow, leaseIsFresh } from '../lib/game/clock'
import { createInitialState } from '../lib/game/engine'
import { simulatedSample } from '../lib/game/simulator'
import { DEFAULT_SETTINGS } from '../lib/game/types'
import type { GlucoseSample, Settings } from '../lib/game/types'

const settings: Settings = { ...DEFAULT_SETTINGS }
const MINUTE = 60_000

function steady(at: number): GlucoseSample {
  return { value: 110, slope: 0, at }
}

describe('catch-up while the panel is closed', () => {
  test('every in-range minute is credited exactly once', () => {
    const { state, events } = advance(createInitialState(0), {
      now: 6 * MINUTE,
      settings,
      sampleAt: steady,
    })
    expect(state.totals.inRangeMs).toBe(6 * MINUTE)
    expect(state.totals.observedMs).toBe(6 * MINUTE)
    expect(state.streakMinutes).toBe(6)
    // Four charged minutes fill the gauge and land one strike.
    expect(state.totals.hits).toBe(1)
    expect(state.power).toBe(50)
    expect(events.some((event) => event.kind === 'strike')).toBe(true)
  })

  test('out-of-range minutes still count as observed time', () => {
    const sampleAt = (at: number): GlucoseSample => ({
      value: at <= 3 * MINUTE ? 110 : 220,
      slope: 0,
      at,
    })
    const { state } = advance(createInitialState(0), {
      now: 6 * MINUTE,
      settings,
      sampleAt,
    })
    expect(state.totals.inRangeMs).toBe(3 * MINUTE)
    expect(state.totals.observedMs).toBe(6 * MINUTE)
    expect(state.streakMinutes).toBe(0)
  })

  test('a long absence is capped instead of crediting days at once', () => {
    const { state } = advance(createInitialState(0), {
      now: 48 * 60 * MINUTE,
      settings,
      sampleAt: steady,
    })
    expect(state.totals.inRangeMs).toBe(MAX_CATCH_UP_MS)
    expect(state.totals.observedMs).toBe(MAX_CATCH_UP_MS)
  })

  test('hours of demo play still progress the knight', () => {
    const demo: Settings = { ...settings, demoSpeed: 60 }
    const { state } = advance(createInitialState(0), {
      now: MAX_CATCH_UP_MS,
      settings: demo,
      sampleAt: (at) => simulatedSample(demo.demoSeed, at),
      random: () => 0.5,
    })
    expect(state.defeated).toBeGreaterThan(5)
    expect(state.level).toBeGreaterThan(1)
    expect(state.totals.inRangeMs).toBeGreaterThan(0)
    expect(state.totals.inRangeMs).toBeLessThanOrEqual(state.totals.observedMs)
  })

  test('a frozen bridge reading stops credit after the stale window', () => {
    const frozen = { value: 110, slope: 0, at: 0 }
    const { state } = advance(createInitialState(0), {
      now: 30 * MINUTE,
      settings: { ...settings, source: 'bridge' },
      sampleAt: () => frozen,
    })
    expect(state.totals.inRangeMs).toBe(12 * MINUTE)
    expect(state.connection).toBe('stale')
  })
})

describe('reopening the panel', () => {
  test('the gap between the saved state and the demo clock is credited', () => {
    const demo: Settings = { ...settings, demoSpeed: 60 }
    // Twelve real minutes at 60× are twelve game hours.
    const now = 12 * 60 * MINUTE
    const { state } = resume(createInitialState(0), {
      now,
      settings: demo,
      sampleAt: steady,
    })
    expect(state.updatedAt).toBe(now)
    expect(state.totals.observedMs).toBe(now)
    expect(state.totals.inRangeMs).toBe(now)

    // The plain catch-up would have trimmed the start of the same gap.
    const trimmed = advance(createInitialState(0), {
      now,
      settings: demo,
      sampleAt: steady,
    })
    expect(trimmed.state.totals.inRangeMs).toBe(MAX_CATCH_UP_MS)
  })

  test('an absence longer than a game day is trimmed, not replayed', () => {
    const now = 48 * 60 * MINUTE
    const { state } = resume(createInitialState(0), {
      now,
      settings,
      sampleAt: steady,
    })
    expect(state.updatedAt).toBe(now)
    expect(state.totals.inRangeMs).toBe(RESUME_CAP_MS)
    expect(state.totals.observedMs).toBe(RESUME_CAP_MS)
  })

  test('a gap of exactly a game day is credited in full', () => {
    const full = resume(createInitialState(0), {
      now: RESUME_CAP_MS,
      settings,
      sampleAt: steady,
    })
    expect(full.state.totals.inRangeMs).toBe(RESUME_CAP_MS)
    expect(full.state.updatedAt).toBe(RESUME_CAP_MS)

    // One minute past the cap, the same game day is credited and no more.
    const late = resume(createInitialState(0), {
      now: RESUME_CAP_MS + MINUTE,
      settings,
      sampleAt: steady,
    })
    expect(late.state.totals.inRangeMs).toBe(RESUME_CAP_MS)
    expect(late.state.updatedAt).toBe(RESUME_CAP_MS + MINUTE)
  })

  test('a stale bridge reading advances the clock without inventing credit', () => {
    const frozen = { value: 110, slope: 0, at: 0 }
    const { state } = resume(createInitialState(0), {
      now: 30 * MINUTE,
      settings: { ...settings, source: 'bridge' },
      sampleAt: () => frozen,
    })
    expect(state.updatedAt).toBe(30 * MINUTE)
    expect(state.totals.inRangeMs).toBe(12 * MINUTE)
    expect(state.connection).toBe('stale')
  })

  test('resuming with nothing to credit changes nothing', () => {
    const start = createInitialState(1000)
    expect(resume(start, { now: 1000, settings, sampleAt: steady }).state).toBe(
      start,
    )
  })
})

describe('clock safety', () => {
  test('advancing to the same instant changes nothing', () => {
    const start = createInitialState(1000)
    const result = advance(start, { now: 1000, settings, sampleAt: steady })
    expect(result.state).toBe(start)
    expect(result.events).toHaveLength(0)
  })

  test('a clock that jumps backwards resynchronises without reward', () => {
    const start = { ...createInitialState(10 * MINUTE), power: 40 }
    const { state, events } = advance(start, {
      now: 5 * MINUTE,
      settings,
      sampleAt: steady,
    })
    expect(state.updatedAt).toBe(5 * MINUTE)
    expect(state.power).toBe(40)
    expect(events).toHaveLength(0)
  })

  test('the demo clock keeps its pace while the panel is closed', () => {
    expect(feedClockNow({ at: 1_000_000, clock: 5_000_000 }, 1_060_000, 60)).toBe(
      5_000_000 + 60_000 * 60,
    )
    expect(feedClockNow(null, 42, 60)).toBe(42)
    expect(feedClockNow({ at: 2_000, clock: 1_000 }, 1_000, 60)).toBe(1_000)
  })

  test('the panel lease expires so the worker can take over', () => {
    expect(leaseIsFresh(1_000, 1_000, 20_000)).toBe(true)
    expect(leaseIsFresh(1_000, 20_500, 20_000)).toBe(true)
    expect(leaseIsFresh(1_000, 21_500, 20_000)).toBe(false)
    expect(leaseIsFresh(0, 1_790_000_000_000, 20_000)).toBe(false)
    expect(leaseIsFresh(undefined, 1_000, 20_000)).toBe(false)
    expect(leaseIsFresh('soon', 1_000, 20_000)).toBe(false)
  })
})
