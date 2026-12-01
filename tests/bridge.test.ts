import { describe, expect, test } from 'bun:test'
import {
  normalizeBridgePayload,
  parseBridgeReading,
  parseCgmReading,
  trackReading,
} from '../lib/game/bridge'

const base = { now: 1_700_000_000_000, defaultUnit: 'mgdl' as const }

describe('parseBridgeReading', () => {
  test('accepts mg/dL readings in all supported shapes', () => {
    expect(parseBridgeReading({ valueMgdl: 112 }, base)?.value).toBe(112)
    expect(parseBridgeReading({ mgdl: 118 }, base)?.value).toBe(118)
    expect(parseBridgeReading({ value: 115, at: base.now }, base)?.value).toBe(115)
  })

  test('converts mmol/L readings and infers the unit for tiny values', () => {
    const declared = parseBridgeReading({ value: 6.4, unit: 'mmol' }, base)
    expect(declared?.value).toBeCloseTo(115.3, 1)
    const inferred = parseBridgeReading({ value: 6.4 }, base)
    expect(inferred?.value).toBeCloseTo(115.3, 1)
  })

  test('rejects impossible or malformed readings so a bad feed cannot move the game', () => {
    expect(parseBridgeReading(null, base)).toBeNull()
    expect(parseBridgeReading('110', base)).toBeNull()
    expect(parseBridgeReading({}, base)).toBeNull()
    expect(parseBridgeReading({ value: 'high' }, base)).toBeNull()
    expect(parseBridgeReading({ value: -4 }, base)).toBeNull()
    expect(parseBridgeReading({ valueMgdl: 900 }, base)).toBeNull()
    expect(parseBridgeReading({ valueMgdl: 5 }, base)).toBeNull()
  })

  test('clamps timestamps into a believable window', () => {
    const future = parseBridgeReading(
      { valueMgdl: 110, at: base.now + 60 * 60_000 },
      base,
    )
    expect(future?.at).toBe(base.now)
    const ancient = parseBridgeReading(
      { valueMgdl: 110, at: base.now - 6 * 60 * 60_000 },
      base,
    )
    expect(ancient?.at).toBe(base.now)
  })

  test('unwraps nested payloads', () => {
    expect(normalizeBridgePayload({ reading: { value: 5 } }, base)?.value).toBeCloseTo(
      90.1,
      1,
    )
    expect(normalizeBridgePayload({ sample: { valueMgdl: 121 } }, base)?.value).toBe(121)
    expect(normalizeBridgePayload(96, base)?.value).toBe(96)
  })
})

describe('trackReading', () => {
  test('derives the first slope, then smooths later ones', () => {
    const first = trackReading(null, { value: 100, slope: 0, at: 0 })
    expect(first).toEqual({ value: 100, at: 0, slope: 0, readings: 1 })

    const second = trackReading(first, { value: 110, slope: 0, at: 5 * 60_000 })
    expect(second.slope).toBe(2)

    const third = trackReading(second, { value: 130, slope: 0, at: 10 * 60_000 })
    expect(third.slope).toBeCloseTo(2.9, 1)
    expect(third.readings).toBe(3)
  })

  test('duplicate timestamps keep the old trend', () => {
    const first = trackReading(null, { value: 100, slope: 0, at: 0 })
    const duplicate = trackReading(first, { value: 200, slope: 0, at: 0 })
    expect(duplicate.slope).toBe(0)
    expect(duplicate.value).toBe(200)
  })

  test('the point counter is bounded so a long feed stays cheap', () => {
    let reading = trackReading(null, { value: 100, slope: 0, at: 0 })
    for (let i = 1; i < 30; i++) {
      reading = trackReading(reading, { value: 100 + i, slope: 0, at: i * 5 * 60_000 })
    }
    expect(reading.readings).toBe(10)
  })
})

describe('parseCgmReading', () => {
  test('round-trips a stored reading', () => {
    const reading = { value: 112, at: 1_700_000_000_000, slope: 1.5, readings: 3 }
    expect(parseCgmReading(reading)).toEqual(reading)
  })

  test('repairs or rejects junk', () => {
    expect(parseCgmReading(null)).toBeNull()
    expect(parseCgmReading({ value: 110 })).toBeNull()
    expect(parseCgmReading({ value: 110, at: 5 })).toEqual({
      value: 110,
      at: 5,
      slope: 0,
      readings: 1,
    })
  })
})
