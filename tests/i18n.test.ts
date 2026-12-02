import { afterEach, describe, expect, test } from 'bun:test'
import {
  TABLES,
  applyI18n,
  detectLocale,
  getLocale,
  setLocale,
  t,
} from '../lib/i18n'

afterEach(() => setLocale('en'))

describe('the panel language', () => {
  test('a Turkish browser gets Turkish, anything else English', () => {
    expect(detectLocale('tr-TR')).toBe('tr')
    expect(detectLocale('TR')).toBe('tr')
    expect(detectLocale('en-US')).toBe('en')
    expect(detectLocale('de-DE')).toBe('en')
    expect(detectLocale('')).toBe('en')
  })

  test('English is the default and Turkish is opt-in', () => {
    expect(getLocale()).toBe('en')
    expect(t('mode.focus')).toBe('Focus')
    expect(t('meter.shield')).toBe('Shield')
    setLocale('tr')
    expect(getLocale()).toBe('tr')
    expect(t('mode.focus')).toBe('Odak')
    expect(t('meter.shield')).toBe('Kalkan')
  })

  test('placeholders are filled and unknown keys pass through', () => {
    setLocale('tr')
    expect(t('goal.progress', { done: 30, goal: 120 })).toBe(
      '30 / 120 dk aralıkta',
    )
    expect(t('canvas.label')).toContain('Şövalye')
    expect(t('no.such.key')).toBe('no.such.key')
    expect(t('log.damage', { kind: 'Vuruş', damage: 40, name: 'X' })).toBe(
      'Vuruş — X canavarına 40 hasar',
    )
  })

  test('both locales cover exactly the same keys', () => {
    const en = Object.keys(TABLES.en).sort()
    const tr = Object.keys(TABLES.tr).sort()
    expect(tr).toEqual(en)
    for (const key of en) {
      expect(TABLES.en[key]?.length).toBeGreaterThan(0)
      expect(TABLES.tr[key]?.length).toBeGreaterThan(0)
    }
  })

  test('every Turkish string has an English source', () => {
    setLocale('tr')
    const tr = (key: string) => t(key)
    const englishKnown = [
      'app.tagline',
      'week.recap',
      'hint.next',
      'notice.goal.body',
      'popup.foe',
      'log.damage',
      'badge.boss-slayer',
      'trait.swift',
    ]
    for (const key of englishKnown) {
      expect(tr(key)).not.toBe(key)
    }
    // Labels the engine and the store listing rely on stay pinned.
    expect(t('mode.hyper')).toBe('Hiper Savaşçı')
    expect(t('unit.mmol')).toBe('mmol/L')
    expect(t('badge.ten-slays')).toBe('On düşman')
  })

  test('applying the static copy is a DOM helper, not a renderer', () => {
    // The static pass runs only in a page; the helper itself never throws
    // outside one, so the panel boot can call it unconditionally.
    expect(typeof applyI18n).toBe('function')
  })
})
