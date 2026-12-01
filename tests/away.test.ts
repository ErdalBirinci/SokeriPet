import { describe, expect, test } from 'bun:test'
import {
  awaySummary,
  formatMinutes,
  formatSpan,
  type AwayMark,
} from '../lib/game/away'
import type { GameState, Totals } from '../lib/game/types'

const MINUTE = 60_000

function mark(over: Partial<AwayMark> = {}): AwayMark {
  return {
    at: 0,
    level: 3,
    defeated: 7,
    inRangeMs: 0,
    ...over,
  }
}

function state(
  over: Partial<Pick<GameState, 'level' | 'defeated'>> & {
    totals?: Partial<Totals>
  } = {},
): Pick<GameState, 'level' | 'defeated' | 'totals'> {
  return {
    level: over.level ?? 3,
    defeated: over.defeated ?? 7,
    totals: {
      hits: 0,
      crits: 0,
      misses: 0,
      recoveries: 0,
      inRangeMs: 0,
      observedMs: 0,
      ...over.totals,
    },
  }
}

describe('away summary', () => {
  test('a live bridge reads both numbers in plain minutes', () => {
    const text = awaySummary(
      mark(),
      state({
        level: 4,
        defeated: 9,
        totals: { inRangeMs: 11 * MINUTE, observedMs: 12 * MINUTE },
      }),
      { wallNow: 12 * MINUTE, minutesPerMinute: 1 },
    )
    expect(text).toBe(
      'While you were away · 12 min · 11 min in range · 2 foes slain · level 3 → 4',
    )
  })

  test('demo game time is written as hours and marked as cavern time', () => {
    const text = awaySummary(
      mark(),
      state({ totals: { inRangeMs: 700 * MINUTE } }),
      { wallNow: 12 * MINUTE, minutesPerMinute: 60 },
    )
    // 12 real minutes are 700 game minutes at 60×; one unit cannot name both.
    expect(text).not.toContain('700 min')
    expect(text).toBe(
      'While you were away · 12 min · 11 h 40 m in range (cavern time)',
    )
  })

  test('time dropped by the resume cap is admitted', () => {
    const text = awaySummary(mark(), state(), {
      wallNow: 12 * MINUTE,
      minutesPerMinute: 60,
      skippedMs: 3 * 60 * MINUTE,
    })
    expect(text).toBe('While you were away · 12 min · 3 h skipped')
  })

  test('a sub-minute gain is not reported as zero minutes', () => {
    const text = awaySummary(mark(), state({ totals: { inRangeMs: 30_000 } }), {
      wallNow: 12 * MINUTE,
      minutesPerMinute: 60,
    })
    expect(text).not.toContain('in range')
    expect(text).toBe('While you were away · 12 min · the knight rested')
  })

  test('a short absence says nothing', () => {
    expect(
      awaySummary(mark(), state(), { wallNow: 30_000, minutesPerMinute: 1 }),
    ).toBeNull()
  })

  test('a quiet gap ends with the knight resting', () => {
    const text = awaySummary(mark(), state(), {
      wallNow: 12 * MINUTE,
      minutesPerMinute: 1,
    })
    expect(text).toBe('While you were away · 12 min · the knight rested')
  })

  test('a reset between saves cannot produce negative progress', () => {
    const text = awaySummary(
      mark({ level: 9, defeated: 20, inRangeMs: 40 * MINUTE }),
      state({ level: 2, defeated: 4, totals: { inRangeMs: 0 } }),
      { wallNow: 12 * MINUTE, minutesPerMinute: 1 },
    )
    expect(text).toBe('While you were away · 12 min · the knight rested')
  })

  test('one kill is singular', () => {
    const text = awaySummary(mark(), state({ defeated: 8 }), {
      wallNow: 12 * MINUTE,
      minutesPerMinute: 1,
    })
    expect(text).toContain('1 foe slain')
  })

  test('spans read as hours and minutes once they pass an hour', () => {
    expect(formatSpan(59 * MINUTE)).toBe('59 min')
    expect(formatSpan(60 * MINUTE)).toBe('1 h')
    expect(formatSpan(61 * MINUTE)).toBe('1 h 1 m')
    expect(formatSpan(700 * MINUTE)).toBe('11 h 40 m')
    expect(formatSpan(24 * 60 * MINUTE)).toBe('24 h')
    expect(formatSpan(-5 * MINUTE)).toBe('0 min')
    // The panel prints streak minutes through the same hour-and-minute format.
    expect(formatMinutes(0)).toBe('0 min')
    expect(formatMinutes(59)).toBe('59 min')
    expect(formatMinutes(60)).toBe('1 h')
    expect(formatMinutes(700)).toBe('11 h 40 m')
  })

  test('the panel streak and the summary in-range span share one format', () => {
    // One game minute must read the same next to the panel's streak, in the
    // popup and inside the away summary; only the clock marker may differ.
    for (const minutes of [1, 59, 60, 61, 700]) {
      const text = awaySummary(
        mark(),
        state({ totals: { inRangeMs: minutes * MINUTE } }),
        { wallNow: 12 * MINUTE, minutesPerMinute: 60 },
      )!
      const [, , inRange] = text.split(' · ')
      expect(inRange).toBe(`${formatMinutes(minutes)} in range (cavern time)`)
    }
  })
})
