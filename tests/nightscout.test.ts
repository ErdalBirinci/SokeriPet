import { describe, expect, test } from 'bun:test'
import {
  nightscoutEntriesUrl,
  nightscoutHeaders,
  nightscoutOrigin,
  normalizeNightscoutUrl,
  parseNightscoutEntries,
  sha1Hex,
} from '../lib/game/nightscout'

const now = 1_700_000_000_000

describe('Nightscout address', () => {
  test('keeps only a plain http(s) site address', () => {
    expect(normalizeNightscoutUrl('')).toBeNull()
    expect(normalizeNightscoutUrl('   ')).toBeNull()
    expect(normalizeNightscoutUrl('ns.example.com')).toBeNull()
    expect(normalizeNightscoutUrl('ftp://ns.example.com')).toBeNull()
    expect(normalizeNightscoutUrl('https://user:pass@ns.example.com')).toBeNull()
    expect(normalizeNightscoutUrl('https://ns.example.com/')).toBe(
      'https://ns.example.com',
    )
    expect(normalizeNightscoutUrl('https://ns.example.com///')).toBe(
      'https://ns.example.com',
    )
    expect(normalizeNightscoutUrl('https://ns.example.com/?a=1#b')).toBe(
      'https://ns.example.com',
    )
    expect(normalizeNightscoutUrl('https://example.com/nightscout')).toBe(
      'https://example.com/nightscout',
    )
    expect(normalizeNightscoutUrl('http://192.168.1.5:1337')).toBe(
      'http://192.168.1.5:1337',
    )
  })

  test('asks permission for one origin, never the whole web', () => {
    expect(nightscoutOrigin('')).toBeNull()
    expect(nightscoutOrigin('https://ns.example.com/')).toBe(
      'https://ns.example.com/*',
    )
    expect(nightscoutOrigin('http://192.168.1.5:1337/nightscout')).toBe(
      'http://192.168.1.5:1337/*',
    )
    expect(nightscoutEntriesUrl('https://ns.example.com')).toBe(
      'https://ns.example.com/api/v1/entries.json?count=2',
    )
    expect(nightscoutEntriesUrl('nonsense')).toBeNull()
  })

  test('sends the SHA-1 of the API secret, or nothing', async () => {
    expect(await nightscoutHeaders('')).toEqual({})
    expect(await nightscoutHeaders('   ')).toEqual({})
    expect(await sha1Hex('abc')).toBe(
      'a9993e364706816aba3e25717850c26c9cd0d89d',
    )
    expect(await nightscoutHeaders('secret')).toEqual({
      'api-secret': await sha1Hex('secret'),
    })
  })
})

describe('Nightscout entries', () => {
  test('the newest entry becomes the reading and the trend', () => {
    const sample = parseNightscoutEntries(
      [
        { sgv: 126, date: now, direction: 'Flat' },
        { sgv: 112, date: now - 5 * 60_000 },
      ],
      now,
    )
    expect(sample).toEqual({ value: 126, slope: 2.8, at: now })
  })

  test('a single entry has no trend yet', () => {
    expect(parseNightscoutEntries([{ sgv: 108, date: now }], now)).toEqual({
      value: 108,
      slope: 0,
      at: now,
    })
  })

  test('impossible, stale and future entries are ignored', () => {
    expect(parseNightscoutEntries(undefined, now)).toBeNull()
    expect(parseNightscoutEntries({}, now)).toBeNull()
    expect(parseNightscoutEntries([], now)).toBeNull()
    expect(parseNightscoutEntries([{ sgv: 5, date: now }], now)).toBeNull()
    expect(parseNightscoutEntries([{ sgv: 9000, date: now }], now)).toBeNull()
    expect(parseNightscoutEntries([{ sgv: 110 }], now)).toBeNull()
    expect(
      parseNightscoutEntries([{ sgv: 110, date: now - 61 * 60_000 }], now),
    ).toBeNull()
    expect(
      parseNightscoutEntries([{ sgv: 110, date: now + 5 * 60_000 }], now),
    ).toBeNull()
  })

  test('skips a bad newest entry and uses the next good one', () => {
    const sample = parseNightscoutEntries(
      [
        { sgv: 0, date: now },
        { sgv: 140, date: now - 60_000 },
        { sgv: 130, date: now - 6 * 60_000 },
      ],
      now,
    )
    expect(sample?.value).toBe(140)
    expect(sample?.slope).toBe(2)
  })
})
