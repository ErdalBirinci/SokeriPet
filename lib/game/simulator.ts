import { MINUTE_MS } from './glucose'
import type { GlucoseSample } from './types'

const BASELINE = 112
const MEAL_INTERVAL_MS = 55 * MINUTE_MS
const MEAL_SIGMA = 11 * MINUTE_MS
const DIP_SIGMA = 9 * MINUTE_MS
const SLOPE_WINDOW_MIN = 0.5

function hash01(seed: number, index: number): number {
  let x = Math.imul(seed + 1, 374761393) ^ Math.imul(index + 1, 668265263)
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

function bump(at: number, center: number, sigma: number): number {
  const distance = (at - center) / sigma
  return Math.exp(-0.5 * distance * distance)
}

/** Glucose level in mg/dL. Pure: any process can compute it for any instant. */
export function simulatedValue(seed: number, at: number): number {
  let value = BASELINE
  value += 15 * Math.sin(at / (57 * MINUTE_MS) + seed * 0.7)
  value += 6 * Math.sin(at / (17 * MINUTE_MS) + seed * 1.9)

  const index = Math.round(at / MEAL_INTERVAL_MS)
  for (let i = index - 2; i <= index + 2; i++) {
    const center = i * MEAL_INTERVAL_MS + hash01(seed, i) * 18 * MINUTE_MS
    const size = 52 + hash01(seed, i + 101) * 34
    value += size * bump(at, center, MEAL_SIGMA)
    if (hash01(seed, i + 202) < 0.34) {
      const dipCenter =
        center + 26 * MINUTE_MS + hash01(seed, i + 303) * 8 * MINUTE_MS
      value -= (34 + hash01(seed, i + 404) * 24) * bump(at, dipCenter, DIP_SIGMA)
    }
  }
  return Math.min(340, Math.max(45, value))
}

/**
 * A reading at an instant. Because the curve is stateless, the background
 * service worker can reconstruct any moment the panel was closed, and the
 * panel sees exactly the same trace.
 */
export function simulatedSample(seed: number, at: number): GlucoseSample {
  const value = simulatedValue(seed, at)
  const ahead = simulatedValue(seed, at + SLOPE_WINDOW_MIN * MINUTE_MS)
  const slope = (ahead - value) / SLOPE_WINDOW_MIN
  return {
    value: Math.round(value * 10) / 10,
    slope: Math.round(slope * 10) / 10,
    at,
  }
}
