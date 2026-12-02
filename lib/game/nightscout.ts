import { MINUTE_MS, clampSlope } from './glucose'
import type { GlucoseSample } from './types'

/**
 * The built-in Nightscout feed: the player enters their own site, the extension
 * asks for permission for that origin only, and the worker polls it once a
 * minute. Nothing is sent anywhere else and no reading is stored on a server.
 */

export const NIGHTSCOUT_PATH = '/api/v1/entries.json'

/** The address the player typed, without a trailing slash, or null if invalid. */
export function normalizeNightscoutUrl(value: string): string | null {
  const raw = value.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    url.hash = ''
    url.search = ''
    url.pathname = url.pathname.replace(/\/+$/, '')
    return url.toString().replace(/\/$/, '')
  } catch {
    return null
  }
}

/**
 * The single origin permission to request, e.g. `https://ns.example.com/*`.
 * The manifest declares the broad pattern, but Chrome only prompts for this one.
 */
export function nightscoutOrigin(value: string): string | null {
  const normalized = normalizeNightscoutUrl(value)
  if (!normalized) return null
  const parsed = new URL(normalized)
  return `${parsed.protocol}//${parsed.host}/*`
}

/** The entries URL for a site, or null when the address is unusable. */
export function nightscoutEntriesUrl(value: string, count = 2): string | null {
  const normalized = normalizeNightscoutUrl(value)
  if (!normalized) return null
  return `${normalized}${NIGHTSCOUT_PATH}?count=${count}`
}

/**
 * Nightscout returns entries newest first: `{ sgv, date, direction }`.
 *
 * `sgv` is already mg/dL, so the value needs no conversion. The slope comes
 * from the second-newest entry, which is the trend Nightscout itself draws.
 * Anything outside 20–600 mg/dL, older than an hour or more than a minute in
 * the future is ignored, so a broken site cannot move the game.
 */
export function parseNightscoutEntries(
  value: unknown,
  now: number,
): GlucoseSample | null {
  if (!Array.isArray(value)) return null
  const points: { value: number; at: number }[] = []
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const sgv = Number(record.sgv)
    const at = Number(record.date)
    if (!Number.isFinite(sgv) || sgv < 20 || sgv > 600) continue
    if (!Number.isFinite(at) || at <= 0) continue
    if (at > now + MINUTE_MS) continue
    if (now - at > 60 * MINUTE_MS) continue
    points.push({ value: Math.round(sgv * 10) / 10, at })
    if (points.length === 2) break
  }
  const latest = points[0]
  if (!latest) return null
  const previous = points[1]
  let slope = 0
  if (previous) {
    const minutes = (latest.at - previous.at) / MINUTE_MS
    if (minutes > 0.05 && minutes < 30) {
      slope = clampSlope((latest.value - previous.value) / minutes)
    }
  }
  return { value: latest.value, slope, at: latest.at }
}

export async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-1',
    new TextEncoder().encode(text),
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** Nightscout expects the SHA-1 of the API secret in `api-secret`. */
export async function nightscoutHeaders(
  token: string,
): Promise<Record<string, string>> {
  const secret = token.trim()
  if (!secret) return {}
  return { 'api-secret': await sha1Hex(secret) }
}
