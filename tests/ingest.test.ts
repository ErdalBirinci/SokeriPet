import { describe, expect, test } from 'bun:test'
import { advance } from '../lib/game/advance'
import type { CgmReading } from '../lib/game/bridge'
import { createInitialState } from '../lib/game/engine'
import { ingestReading } from '../lib/game/ingest'
import { DEFAULT_SETTINGS } from '../lib/game/types'
import type { Settings } from '../lib/game/types'

const MINUTE = 60_000
const bridge: Settings = { ...DEFAULT_SETTINGS, source: 'bridge' }

/** A reading that has been live for a while, so its trend is settled. */
function reading(value: number, at: number): CgmReading {
  return { value, at, slope: 0, readings: 3 }
}

describe('bridge ingestion', () => {
  test('the minutes before a new reading belong to the previous one', () => {
    const result = ingestReading({
      raw: { valueMgdl: 250, at: 6 * MINUTE },
      now: 6 * MINUTE + 30_000,
      settings: bridge,
      state: createInitialState(0),
      previous: reading(110, 0),
      live: false,
    })

    // Six minutes at 110 mg/dL are in range; at 250 they would not be.
    expect(result?.settled?.totals.inRangeMs).toBe(6 * MINUTE)
    expect(result?.settled?.totals.observedMs).toBe(6 * MINUTE)
    expect(result?.settled?.updatedAt).toBe(6 * MINUTE)
    expect(result?.settled?.connection).toBe('live')
    expect(result?.reading.value).toBe(250)
    expect(result?.reading.at).toBe(6 * MINUTE)
  })

  test('charging the gap to the new value would have lost that time', () => {
    const naive = advance(createInitialState(0), {
      now: 6 * MINUTE,
      settings: bridge,
      sampleAt: () => ({ value: 250, slope: 0, at: 0 }),
    })
    expect(naive.state.totals.inRangeMs).toBe(0)
    expect(naive.state.totals.observedMs).toBe(6 * MINUTE)
  })

  test('a first reading has no earlier value to credit', () => {
    const result = ingestReading({
      raw: { valueMgdl: 110, at: 6 * MINUTE },
      now: 6 * MINUTE,
      settings: bridge,
      state: createInitialState(0),
      previous: null,
      live: false,
    })
    // The gap had no trustworthy reading, so it is waited out, not guessed.
    expect(result?.settled?.totals.observedMs).toBe(0)
    expect(result?.settled?.totals.inRangeMs).toBe(0)
    expect(result?.settled?.updatedAt).toBe(6 * MINUTE)
  })

  test('an open panel keeps its own state', () => {
    const result = ingestReading({
      raw: { valueMgdl: 250, at: 6 * MINUTE },
      now: 6 * MINUTE,
      settings: bridge,
      state: createInitialState(0),
      previous: reading(110, 0),
      live: true,
    })
    expect(result?.settled).toBeNull()
    expect(result?.reading.value).toBe(250)
  })

  test('demo play never adopts a bridge timestamp', () => {
    const result = ingestReading({
      raw: { valueMgdl: 250, at: 6 * MINUTE },
      now: 6 * MINUTE,
      settings: { ...bridge, source: 'demo' },
      state: createInitialState(0),
      previous: reading(110, 0),
      live: false,
    })
    expect(result?.settled).toBeNull()
  })

  test('a reading older than the loop cannot rewind it', () => {
    const result = ingestReading({
      raw: { valueMgdl: 90, at: 4 * MINUTE },
      now: 10 * MINUTE,
      settings: bridge,
      state: createInitialState(10 * MINUTE),
      previous: reading(110, 0),
      live: false,
    })
    expect(result?.settled).toBeNull()
  })

  test('untrusted payloads are ignored', () => {
    const options = {
      now: 6 * MINUTE,
      settings: bridge,
      state: createInitialState(0),
      previous: reading(110, 0),
      live: false,
    }
    expect(ingestReading({ ...options, raw: { valueMgdl: -3 } })).toBeNull()
    expect(ingestReading({ ...options, raw: { valueMgdl: 12_000 } })).toBeNull()
    expect(ingestReading({ ...options, raw: 'high' })).toBeNull()
  })
})
