import { describe, expect, test } from 'bun:test'
import { simulatedSample, simulatedValue } from '../lib/game/simulator'

const ANCHOR = 1_700_000_000_000
const MINUTE = 60_000

describe('demo feed', () => {
  test('is a pure function of seed and instant', () => {
    expect(simulatedSample(7, ANCHOR)).toEqual(simulatedSample(7, ANCHOR))
    expect(simulatedValue(7, ANCHOR)).toBe(simulatedValue(7, ANCHOR))
  })

  test('different seeds produce different traces', () => {
    const a: number[] = []
    const b: number[] = []
    for (let minute = 0; minute < 180; minute += 10) {
      a.push(simulatedValue(7, ANCHOR + minute * MINUTE))
      b.push(simulatedValue(21, ANCHOR + minute * MINUTE))
    }
    expect(a).not.toEqual(b)
  })

  test('stays within plausible glucose bounds for a full day', () => {
    for (const seed of [7, 21, 42]) {
      for (let minute = 0; minute < 24 * 60; minute += 5) {
        const sample = simulatedSample(seed, ANCHOR + minute * MINUTE)
        expect(Number.isFinite(sample.value)).toBe(true)
        expect(sample.value).toBeGreaterThan(40)
        expect(sample.value).toBeLessThan(350)
        expect(Math.abs(sample.slope)).toBeLessThan(20)
      }
    }
  })

  test('visits both out-of-range zones and mostly holds the target', () => {
    let inRange = 0
    let samples = 0
    let sawLow = false
    let sawHigh = false
    for (const seed of [7, 21, 42]) {
      for (let minute = 0; minute < 24 * 60; minute += 5) {
        const { value } = simulatedSample(seed, ANCHOR + minute * MINUTE)
        samples += 1
        if (value < 70) sawLow = true
        else if (value > 180) sawHigh = true
        else inRange += 1
      }
    }
    expect(sawHigh).toBe(true)
    expect(sawLow).toBe(true)
    expect(inRange / samples).toBeGreaterThan(0.5)
  })

  test('a closed panel can reconstruct the same trace', () => {
    const first = simulatedSample(7, ANCHOR + 90 * MINUTE)
    const later = simulatedSample(7, ANCHOR + 90 * MINUTE)
    expect(later).toEqual(first)
  })
})
