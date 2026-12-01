import { step, type StepResult } from './engine'
import { MINUTE_MS } from './glucose'
import type { GameState, GlucoseSample, Settings } from './types'

/** Progress is credited in one-minute slices so every minute counts exactly once. */
export const SLICE_MS = MINUTE_MS
/** The most time a single catch-up may credit (browser closed for a long while). */
export const MAX_CATCH_UP_MS = 4 * 60 * MINUTE_MS
/** The most game time a reopened panel replays when it settles the gap. */
export const RESUME_CAP_MS = 24 * 60 * MINUTE_MS

export type AdvanceInput = {
  /** Current game clock in milliseconds. */
  now: number
  /** Real wall clock in milliseconds, used for the daily goal's real day. */
  wallNow?: number
  settings: Settings
  /** Glucose reading for a given instant of the game clock. */
  sampleAt: (at: number) => GlucoseSample | null
  random?: () => number
  maxCatchUpMs?: number
}

/**
 * Puts the interaction clocks at `at`, dropping any partial progress toward
 * the next strike. Used when a span is skipped rather than played.
 */
function resync(state: GameState, at: number): GameState {
  return {
    ...state,
    updatedAt: at,
    lastStrikeAt: at,
    lastMonsterHitAt: at,
    inRangeCarryMs: 0,
    awayMs: 0,
    outOfFocusMs: 0,
  }
}

/**
 * Advances the game from `state.updatedAt` to `now`, one minute at a time.
 *
 * This is the only way time passes, so the side panel (smooth frames) and the
 * background service worker (periodic wake-ups) produce identical results, and
 * time spent with the panel closed is reconstructed rather than lost.
 */
export function advance(state: GameState, input: AdvanceInput): StepResult {
  const { now, settings, sampleAt } = input

  if (now === state.updatedAt) return { state, events: [] }

  // A clock that moved backwards (source switch, restarted demo) simply
  // resynchronises; no time is credited and nothing is lost.
  if (now < state.updatedAt) return { state: resync(state, now), events: [] }

  const cap = input.maxCatchUpMs ?? MAX_CATCH_UP_MS
  const earliest = now - cap
  // A gap longer than the cap starts at the cap, never at the start of the gap.
  let current = state.updatedAt < earliest ? resync(state, earliest) : state
  let cursor = current.updatedAt
  const events: StepResult['events'] = []

  let guard = 0
  while (cursor < now && guard++ < 720) {
    const sliceEnd = Math.min(now, cursor + SLICE_MS)
    const result = step(current, {
      now: sliceEnd,
      wallNow: input.wallNow,
      sample: sampleAt(sliceEnd),
      settings,
      random: input.random,
    })
    current = result.state
    events.push(...result.events)
    cursor = sliceEnd
  }

  return { state: current, events }
}

/**
 * Credits the time between a stored state and the live clock when the panel
 * reopens.
 *
 * `advance` alone trims a long span from the start, but the panel must not
 * jump its clock forward and drop the minutes nobody was awake to tick.
 * Resuming replays the whole span in the same minute slices the worker would
 * have used, so the gap is credited before the panel says what happened while
 * it was closed. An absence longer than a game day is trimmed like a long
 * worker catch-up, so a week away cannot stall on a week of slices.
 */
export function resume(state: GameState, input: AdvanceInput): StepResult {
  const { now } = input
  if (!(now > state.updatedAt)) return advance(state, input)

  // Never replay more than one game day, however long the panel stayed shut.
  const from = Math.max(state.updatedAt, now - RESUME_CAP_MS)
  let current = from === state.updatedAt ? state : resync(state, from)

  const events: StepResult['events'] = []
  // One advance plays at most 720 slices, so a full game day takes two passes.
  while (current.updatedAt < now) {
    const next = advance(current, {
      ...input,
      maxCatchUpMs: Number.POSITIVE_INFINITY,
    })
    if (next.state.updatedAt <= current.updatedAt) break
    current = next.state
    events.push(...next.events)
  }
  return { state: current, events }
}
