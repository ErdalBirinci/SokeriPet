import { describe, expect, test } from 'bun:test'
import {
  ZIP_HREF,
  applyMeta,
  readMeta,
  renderMeta,
  storeHref,
  type Release,
} from '../scripts/release-meta'

const release: Release = {
  version: '2.3.4',
  bytes: 30_318,
  storeUrl: '',
}
const listed: Release = {
  ...release,
  storeUrl: 'https://chromewebstore.google.com/detail/sokeripet/abc123',
}

describe('storeHref', () => {
  test('accepts only a real https listing', () => {
    expect(storeHref('')).toBeNull()
    expect(storeHref('   ')).toBeNull()
    expect(storeHref('http://chromewebstore.google.com/detail/x/y')).toBeNull()
    expect(storeHref('chromewebstore.google.com/detail/x/y')).toBeNull()
    expect(storeHref('not a url')).toBeNull()
    expect(storeHref(listed.storeUrl)).toBe(listed.storeUrl)
  })
})

describe('renderMeta', () => {
  test('quotes the version and the rounded size in the hero and install', () => {
    expect(renderMeta('hero', release)).toBe(
      'v2.3.4 · 30 KB ZIP · unpacked extension, Chrome 116 or newer',
    )
    expect(renderMeta('install', release)).toBe('v2.3.4 · 30 KB · Chrome 116+')
  })

  test('offers the ZIP while no listing exists', () => {
    const cta = renderMeta('cta', release)
    expect(cta).toContain(`href="${ZIP_HREF}"`)
    expect(cta).toContain('Download for Chrome')
    expect(cta).not.toContain('https://')
  })

  test('switches the hero and the primary button to the listing', () => {
    expect(renderMeta('hero', listed)).toBe(
      'v2.3.4 · in the Chrome Web Store · or a 30 KB ZIP for manual installs',
    )
    const cta = renderMeta('cta', listed)
    expect(cta).toContain(`href="${listed.storeUrl}"`)
    expect(cta).toContain('Add to Chrome')
    expect(cta).not.toContain(ZIP_HREF)
  })
})

function page(cta: string, eol = '\n'): string {
  return [
    '<p class="download-meta">',
    '  <!-- release:hero -->',
    '  v0.0.0 · 0 KB ZIP · old',
    '  <!-- /release:hero -->',
    '  <!-- release:install -->',
    '  v0.0.0 · 0 KB · old',
    '  <!-- /release:install -->',
    '</p>',
    '<div class="cta-row">',
    '  <!-- release:cta -->',
    `  ${cta}`,
    '  <!-- /release:cta -->',
    '</div>',
  ].join(eol)
}

describe('applyMeta', () => {
  test('rewrites every block from one release', () => {
    const next = applyMeta(page(renderMeta('cta', listed)), release)
    expect(readMeta(next, 'hero')).toBe(renderMeta('hero', release))
    expect(readMeta(next, 'install')).toBe(renderMeta('install', release))
    expect(readMeta(next, 'cta')).toBe(renderMeta('cta', release))
    expect(next).not.toContain('v0.0.0')
  })

  test('is idempotent and keeps CRLF pages in CRLF', () => {
    const once = applyMeta(page(renderMeta('cta', release), '\r\n'), release)
    expect(applyMeta(once, release)).toBe(once)
    expect(once).not.toContain('\n\n')
    expect(once.split('\r\n').length).toBeGreaterThan(1)
  })

  test('refuses a missing marker or a listing that is not https', () => {
    expect(() => applyMeta('<p>no markers</p>', release)).toThrow(
      'release:hero',
    )
    expect(() => applyMeta(page(''), { ...release, storeUrl: 'ftp://x' })).toThrow(
      'https URL',
    )
  })
})
