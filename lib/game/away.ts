import { t } from '../i18n'
import { MINUTE_MS } from './glucose'
import type { GameState } from './types'

/** The progress the panel last showed, so a reopened panel can compare. */
export type AwayMark = {
  /** Wall clock of the last panel save. */
  at: number
  level: number
  defeated: number
  /** Milliseconds spent in range when the panel last saved. */
  inRangeMs: number
}

export type AwaySummaryOptions = {
  /** Wall clock when the panel reopened. */
  wallNow: number
  /**
   * Game minutes per real minute: the demo speed, or 1 for the live bridge.
   * In demo mode the game clock runs faster than the wall clock, so the two
   * spans must not be printed in the same unit.
   */
  minutesPerMinute: number
  /** Game time the resume cap dropped, so the summary can admit it. */
  skippedMs?: number
}

/** Writes a span as minutes, or as hours and minutes once it reaches an hour. */
export function formatSpan(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MINUTE_MS))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`
}

/** Writes minutes of play like the away summary, for the panel and the popup. */
export function formatMinutes(minutes: number): string {
  return formatSpan(minutes * MINUTE_MS)
}

type AwayState = Pick<GameState, 'level' | 'defeated' | 'totals'>

/**
 * One line about what the loop credited while the panel was closed.
 *
 * The absence is wall time, but the progress inside is game time, and in demo
 * mode the game clock runs faster than the wall clock. A span like
 * `12 min · 700 min in range` therefore mixes two clocks in one unit; game
 * minutes are written as hours and marked as cavern time, so the long number
 * can never be read as wall time.
 */
export function awaySummary(
  mark: AwayMark,
  state: AwayState,
  options: AwaySummaryOptions,
): string | null {
  const awayMs = options.wallNow - mark.at
  if (!(awayMs >= MINUTE_MS)) return null

  const inRange = Math.max(
    0,
    state.totals.inRangeMs - mark.inRangeMs,
  )
  const slain = Math.max(0, state.defeated - mark.defeated)
  const levels = Math.max(0, state.level - mark.level)

  const parts = [formatSpan(awayMs)]
  // A sub-minute gain would read as "0 min in range"; wait for a whole minute.
  if (inRange >= MINUTE_MS) {
    const span = formatSpan(inRange)
    parts.push(
      t(
        options.minutesPerMinute > 1
          ? 'away.inRangeCavern'
          : 'away.inRange',
        { span },
      ),
    )
  }
  const skipped = options.skippedMs ?? 0
  if (skipped >= MINUTE_MS) {
    parts.push(t('away.skipped', { span: formatSpan(skipped) }))
  }
  if (slain > 0) {
    parts.push(slain === 1 ? t('away.slainOne') : t('away.slainMany', { count: slain }))
  }
  if (levels > 0) {
    parts.push(t('away.levels', { from: mark.level, to: state.level }))
  }
  if (parts.length === 1) parts.push(t('away.rested'))

  return t('away.summary', { parts: parts.join(' · ') })
}
