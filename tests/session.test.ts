import { describe, expect, test } from 'bun:test'
import { RESUME_CAP_MS } from '../lib/game/advance'
import { parseGameState } from '../lib/game/save'
import { openSession } from '../lib/game/session'
import { DEFAULT_SETTINGS } from '../lib/game/types'
import type { GlucoseSample, Settings } from '../lib/game/types'

const MINUTE = 60_000
const demo: Settings = { ...DEFAULT_SETTINGS, demoSpeed: 60 }

function steady(at: number): GlucoseSample {
  return { value: 110, slope: 0, at }
}

describe('opening the panel', () => {
  test('a legacy save is migrated and its gap is credited', () => {
    const stored = parseGameState(
      {
        version: 1,
        level: 3,
        defeated: 4,
        streakMinutes: 30,
        updatedAt: 0,
        totals: {
          minutesInRange: 30 * MINUTE,
          minutesObserved: 60 * MINUTE,
        },
      },
      0,
    )!
    const session = openSession({
      stored,
      settings: demo,
      wallNow: 12 * MINUTE,
      feed: null,
      sampleAt: steady,
    })
    // No feed anchor means the demo clock starts at wall time; 12 game minutes.
    expect(session.clock).toBe(12 * MINUTE)
    expect(session.state.totals.observedMs).toBe(72 * MINUTE)
    expect(session.state.totals.inRangeMs).toBe(42 * MINUTE)
    expect(session.skippedMs).toBe(0)
  })

  test('time beyond the resume cap is reported instead of replayed', () => {
    const stored = parseGameState({ version: 1, updatedAt: 0 }, 0)!
    const session = openSession({
      stored,
      settings: demo,
      wallNow: 30 * 60 * MINUTE,
      feed: null,
      sampleAt: steady,
    })
    expect(session.state.totals.inRangeMs).toBe(RESUME_CAP_MS)
    expect(session.skippedMs).toBe(30 * 60 * MINUTE - RESUME_CAP_MS)
  })

  test('a stored clock ahead of wall time is never rewound', () => {
    const stored = parseGameState({ version: 1, updatedAt: 5000 }, 0)!
    const session = openSession({
      stored,
      settings: { ...DEFAULT_SETTINGS, source: 'bridge' },
      wallNow: 1000,
      feed: null,
      sampleAt: steady,
    })
    expect(session.clock).toBe(5000)
    expect(session.state.updatedAt).toBe(5000)
    expect(session.skippedMs).toBe(0)
  })
})
