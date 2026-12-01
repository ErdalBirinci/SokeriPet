/** Anchors the accelerated demo clock to wall time. */
export type FeedClock = { at: number; clock: number }

/**
 * The demo feed runs faster than real time, so its game clock cannot be derived
 * from `Date.now()`. Each tick advances the clock by the wall time elapsed since
 * the anchor, scaled by the demo speed — which is what lets a closed panel keep
 * its exact pace when the background takes over.
 */
export function feedClockNow(
  feed: FeedClock | null,
  wallNow: number,
  speed: number,
): number {
  if (!feed || !Number.isFinite(feed.clock) || !Number.isFinite(feed.at)) {
    return wallNow
  }
  const elapsed = Math.max(0, wallNow - feed.at)
  return feed.clock + elapsed * speed
}

/**
 * The panel's claim keeps the worker out of the loop only while it is fresh.
 * A panel that crashed without releasing lets the worker take over.
 */
export function leaseIsFresh(
  claimedAt: unknown,
  now: number,
  leaseMs: number,
): boolean {
  return typeof claimedAt === 'number' && now - claimedAt < leaseMs
}
