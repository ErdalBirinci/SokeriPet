import type { GlucoseSample, Unit } from './types'
import { clampSlope, MINUTE_MS, toMgdl } from './glucose'

/** Runtime message type accepted from other parts of the extension. */
export const BRIDGE_MESSAGE = 'sokeripet:reading'

export type ParseOptions = { now: number; defaultUnit: Unit }

/** A validated feed point plus the trend derived from previous points. */
export type CgmReading = {
  value: number
  at: number
  slope: number
  /** how many points this reading is built from, used to smooth the slope */
  readings: number
}

function readNumber(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return null
}

/**
 * Accepts `{ value, unit }`, `{ valueMgdl }` or `{ mgdl }` and returns a
 * normalized sample in mg/dL. Unknown or impossible readings return null so a
 * broken feed can never move the game.
 */
export function parseBridgeReading(
  input: unknown,
  options: ParseOptions,
): GlucoseSample | null {
  if (!input || typeof input !== 'object') return null
  const record = input as Record<string, unknown>

  const raw = readNumber(record, ['valueMgdl', 'mgdl', 'value'])
  if (raw === null || raw <= 0) return null

  const declared =
    typeof record.unit === 'string' ? record.unit.toLowerCase() : ''
  const unit: Unit =
    declared.startsWith('mmol') || record.unit === 'mmol'
      ? 'mmol'
      : declared.startsWith('mg') || record.unit === 'mgdl'
        ? 'mgdl'
        : record.valueMgdl !== undefined || record.mgdl !== undefined
          ? 'mgdl'
          : raw < 30
            ? 'mmol'
            : options.defaultUnit

  const valueMgdl = toMgdl(raw, unit)
  if (valueMgdl < 20 || valueMgdl > 600) return null

  const atRaw = typeof record.at === 'number' ? record.at : null
  let at = atRaw !== null && Number.isFinite(atRaw) ? atRaw : options.now
  if (at > options.now + MINUTE_MS) at = options.now
  if (options.now - at > 60 * MINUTE_MS) at = options.now

  return { value: Math.round(valueMgdl * 10) / 10, slope: 0, at }
}

/** The bridge may also nest the reading or send a bare number. */
export function normalizeBridgePayload(
  payload: unknown,
  options: ParseOptions,
): GlucoseSample | null {
  if (typeof payload === 'number') {
    return parseBridgeReading({ valueMgdl: payload }, options)
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of ['reading', 'sample', 'data']) {
      if (record[key] !== undefined) return parseBridgeReading(record[key], options)
    }
  }
  return parseBridgeReading(payload, options)
}

/**
 * Folds a new point into the stored reading. Successive points give the slope
 * the panel and the engine need, smoothed so one noisy sample cannot flip the
 * knight into Hyper Warrior.
 */
export function trackReading(
  previous: CgmReading | null,
  sample: GlucoseSample,
): CgmReading {
  if (!previous) {
    return { value: sample.value, at: sample.at, slope: 0, readings: 1 }
  }
  const minutes = (sample.at - previous.at) / MINUTE_MS
  let slope = previous.slope
  if (minutes > 0.05 && minutes < 30) {
    const raw = clampSlope((sample.value - previous.value) / minutes)
    slope = previous.readings <= 1 ? raw : previous.slope * 0.55 + raw * 0.45
  }
  return {
    value: sample.value,
    at: sample.at,
    slope: Math.round(clampSlope(slope) * 10) / 10,
    readings: Math.min(previous.readings + 1, 10),
  }
}

export function parseCgmReading(value: unknown): CgmReading | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const reading = {
    value: record.value,
    at: record.at,
    slope: record.slope,
  }
  if (
    typeof reading.value !== 'number' ||
    !Number.isFinite(reading.value) ||
    typeof reading.at !== 'number' ||
    !Number.isFinite(reading.at)
  ) {
    return null
  }
  return {
    value: reading.value,
    at: reading.at,
    slope: typeof reading.slope === 'number' ? clampSlope(reading.slope) : 0,
    readings:
      typeof record.readings === 'number' ? Math.max(1, Math.min(10, Math.round(record.readings))) : 1,
  }
}
