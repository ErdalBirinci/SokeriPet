import type { HeroMode, Unit, Zone } from './types'

export const MINUTE_MS = 60_000
export const MGDL_PER_MMOL = 18.0182

/** A slope of +3 mg/dL/min or steeper wakes the Hyper Warrior. */
export const HYPER_SLOPE = 3
/** A slope of -3 mg/dL/min or steeper puts the pet to sleep. */
export const HYPO_SLOPE = -3

export function toMgdl(value: number, unit: Unit): number {
  return unit === 'mmol' ? value * MGDL_PER_MMOL : value
}

export function fromMgdl(valueMgdl: number, unit: Unit): number {
  return unit === 'mmol' ? valueMgdl / MGDL_PER_MMOL : valueMgdl
}

export function unitLabel(unit: Unit): string {
  return unit === 'mmol' ? 'mmol/L' : 'mg/dL'
}

export function formatGlucose(valueMgdl: number, unit: Unit): string {
  return unit === 'mmol'
    ? fromMgdl(valueMgdl, unit).toFixed(1)
    : String(Math.round(valueMgdl))
}

/** Badge colour for a zone, shared by the toolbar and the panel. */
export function zoneColor(zone: Zone): string {
  if (zone === 'high') return '#c98a2b'
  if (zone === 'low') return '#3f7fd1'
  return '#2f8f70'
}

export function zoneOf(value: number, low: number, high: number): Zone {
  if (value < low) return 'low'
  if (value > high) return 'high'
  return 'in-range'
}

/**
 * Focus is the happy state. A steep climb (or a high reading still climbing)
 * becomes Hyper Warrior. A steep fall while inside range becomes Hypo Sleep;
 * a fall from above the range is a descent back home, so it stays in focus.
 */
export function modeOf(zone: Zone, slope: number): HeroMode {
  if (zone === 'low') return 'hypo'
  if (slope <= HYPO_SLOPE) return zone === 'high' ? 'focus' : 'hypo'
  if (slope >= HYPER_SLOPE) return 'hyper'
  if (zone === 'high' && slope >= 1.2) return 'hyper'
  return 'focus'
}

export function trendOf(slope: number): '↑↑' | '↑' | '→' | '↓' | '↓↓' {
  if (slope >= HYPER_SLOPE) return '↑↑'
  if (slope >= 1) return '↑'
  if (slope <= HYPO_SLOPE) return '↓↓'
  if (slope <= -1) return '↓'
  return '→'
}

export function clampSlope(slope: number): number {
  if (!Number.isFinite(slope)) return 0
  return Math.max(-25, Math.min(25, slope))
}

export function modeLabel(mode: HeroMode): string {
  if (mode === 'hyper') return 'Hyper Warrior'
  if (mode === 'hypo') return 'Hypo Sleep'
  return 'Focus'
}

