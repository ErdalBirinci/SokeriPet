import { advance } from './advance'
import { normalizeBridgePayload, trackReading, type CgmReading } from './bridge'
import type { GameState, Settings } from './types'

export type IngestOptions = {
  raw: unknown
  /** Wall clock at ingestion time. */
  now: number
  settings: Settings
  /** Stored state before the reading is applied. */
  state: GameState
  /** The reading that was live until this one arrives. */
  previous: CgmReading | null
  /** The open panel is already ticking this state, so it must not be written. */
  live: boolean
}

export type IngestResult = {
  reading: CgmReading
  /** The state settled up to the new reading's timestamp, when it was behind. */
  settled: GameState | null
}

/**
 * Validates an incoming bridge payload and settles the time it ends.
 *
 * A sensor reading is a point sample, but the game credits whole minutes. The
 * minutes before `sample.at` were lived under the *previous* reading, so they
 * are advanced with that value first. Otherwise a jump from 110 to 250 would
 * charge the entire gap to 250 and understate the time in range (or the other
 * way round, inflating it).
 */
export function ingestReading(options: IngestOptions): IngestResult | null {
  const sample = normalizeBridgePayload(options.raw, {
    now: options.now,
    defaultUnit: options.settings.unit,
  })
  if (!sample) return null

  const reading = trackReading(options.previous, sample)
  const settle =
    !options.live &&
    options.settings.source === 'bridge' &&
    sample.at > options.state.updatedAt

  if (!settle) return { reading, settled: null }

  const { state } = advance(options.state, {
    now: sample.at,
    wallNow: options.now,
    settings: options.settings,
    sampleAt: () => options.previous,
  })
  return { reading, settled: state }
}
