import { describe, expect, test } from 'bun:test'
import {
  formatGlucose,
  fromMgdl,
  modeOf,
  toMgdl,
  trendOf,
  unitLabel,
  zoneOf,
} from '../lib/game/glucose'

describe('units', () => {
  test('converts between mg/dL and mmol/L', () => {
    expect(toMgdl(10, 'mmol')).toBeCloseTo(180.18, 1)
    expect(fromMgdl(180.18, 'mmol')).toBeCloseTo(10, 1)
    expect(toMgdl(115, 'mgdl')).toBe(115)
    expect(unitLabel('mmol')).toBe('mmol/L')
    expect(unitLabel('mgdl')).toBe('mg/dL')
  })

  test('formats with the precision each unit expects', () => {
    expect(formatGlucose(99.5, 'mgdl')).toBe('100')
    expect(formatGlucose(toMgdl(5.5, 'mmol'), 'mmol')).toBe('5.5')
    expect(formatGlucose(toMgdl(3.9, 'mmol'), 'mmol')).toBe('3.9')
  })
})

describe('zones and modes', () => {
  test('zone boundaries are exclusive', () => {
    expect(zoneOf(69.9, 70, 180)).toBe('low')
    expect(zoneOf(70, 70, 180)).toBe('in-range')
    expect(zoneOf(180, 70, 180)).toBe('in-range')
    expect(zoneOf(180.1, 70, 180)).toBe('high')
  })

  test('steep climbs become Hyper Warrior, steep falls become Hypo Sleep', () => {
    expect(modeOf('in-range', 3)).toBe('hyper')
    expect(modeOf('in-range', 2.9)).toBe('focus')
    expect(modeOf('high', 4)).toBe('hyper')
    expect(modeOf('high', 1.2)).toBe('hyper')
    expect(modeOf('high', -4)).toBe('focus')
    expect(modeOf('low', 0)).toBe('hypo')
    expect(modeOf('low', 3)).toBe('hypo')
    expect(modeOf('in-range', -3)).toBe('hypo')
    expect(modeOf('in-range', -2.9)).toBe('focus')
  })

  test('trend arrows reflect the slope', () => {
    expect(trendOf(4)).toBe('↑↑')
    expect(trendOf(1.5)).toBe('↑')
    expect(trendOf(0.2)).toBe('→')
    expect(trendOf(-1.5)).toBe('↓')
    expect(trendOf(-4)).toBe('↓↓')
  })
})

