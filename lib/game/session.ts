import { RESUME_CAP_MS, resume } from './advance'
import type { FeedClock } from './clock'
import { feedClockNow } from './clock'
import type { GameState, GlucoseSample, Settings } from './types'

export type SessionInput = {
  /** The parsed game the panel found in storage. */
  stored: GameState
  settings: Settings
  wallNow: number
  /** Demo clock anchor; the live bridge has none. */
  feed: FeedClock | null
  sampleAt: (at: number) => GlucoseSample | null
}

export type Session = {
  state: GameState
  /** Game clock the panel should carry on from. */
  clock: number
  /** Game time beyond the resume cap that was not replayed. */
  skippedMs: number
}

/**
 * Settles the gap between the stored game and the live clock when the panel
 * opens, and reports how much game time the resume cap had to drop.
 */
export function openSession(input: SessionInput): Session {
  const { settings, wallNow } = input
  const stored = input.stored
  const liveClock =
    settings.source === 'demo'
      ? feedClockNow(input.feed, wallNow, settings.demoSpeed)
      : wallNow
  const clock = Math.max(liveClock, stored.updatedAt)
  const skippedMs = Math.max(0, clock - stored.updatedAt - RESUME_CAP_MS)
  const state = resume(stored, {
    now: clock,
    wallNow,
    settings,
    sampleAt: input.sampleAt,
  }).state
  return { state, clock, skippedMs }
}
