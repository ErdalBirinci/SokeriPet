/**
 * The landing page quotes the release three times: the version and archive size
 * in the hero, the same pair in the install section, and the primary call to
 * action. All three live between marker comments and are written by
 * `bun run release`, so a version bump or a store listing can never leave the
 * page describing an older build.
 */

export type MetaName = 'hero' | 'install' | 'cta'

const NAMES: MetaName[] = ['hero', 'install', 'cta']

/** The archive the landing page hands out for a manual install. */
export const ZIP_HREF = 'download/SokeriPet-chrome.zip'

/** Everything the page needs to know about the release it describes. */
export type Release = {
  version: string
  bytes: number
  /** Chrome Web Store listing; empty while the extension is not listed. */
  storeUrl: string
}

/** A store listing is only usable when it is a real https URL. */
export function storeHref(value: string): string | null {
  const raw = value.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** What the page should say for one marker, given the archive that is served. */
export function renderMeta(name: MetaName, release: Release): string {
  const kb = Math.round(release.bytes / 1024)
  const store = storeHref(release.storeUrl)
  if (name === 'hero') {
    return release.version && store
      ? `v${release.version} · in the Chrome Web Store · or a ${kb} KB ZIP for manual installs`
      : `v${release.version} · ${kb} KB ZIP · unpacked extension, Chrome 116 or newer`
  }
  if (name === 'install') {
    return `v${release.version} · ${kb} KB · Chrome 116+`
  }
  return store
    ? `<a class="btn btn-solid" href="${store}" rel="noopener">Add to Chrome</a> <a class="btn btn-line" href="#install">How to install</a>`
    : `<a class="btn btn-solid" href="${ZIP_HREF}" download>Download for Chrome</a> <a class="btn btn-line" href="#install">How to install</a>`
}

function block(name: MetaName): RegExp {
  return new RegExp(
    `([ \\t]*)<!-- release:${name} -->\\r?\\n([\\s\\S]*?)\\r?\\n[ \\t]*<!-- /release:${name} -->`,
  )
}

/** The text the page currently quotes for a marker, or null if it is gone. */
export function readMeta(html: string, name: MetaName): string | null {
  const text = html.match(block(name))?.[2]
  return text === undefined ? null : text.trim()
}

/** Rewrites every marker block, keeping the page's own indentation and newlines. */
export function applyMeta(html: string, release: Release): string {
  const stored = storeHref(release.storeUrl)
  if (release.storeUrl.trim() && !stored) {
    throw new Error(
      `storeUrl must be an https URL (got ${JSON.stringify(release.storeUrl)}); leave it empty before the listing is live.`,
    )
  }
  const eol = html.includes('\r\n') ? '\r\n' : '\n'
  let out = html
  for (const name of NAMES) {
    const pattern = block(name)
    if (!pattern.test(out)) {
      throw new Error(`docs/index.html is missing the release:${name} marker`)
    }
    out = out.replace(pattern, (_match: string, indent: string) =>
      [
        `${indent}<!-- release:${name} -->`,
        `${indent}${renderMeta(name, release)}`,
        `${indent}<!-- /release:${name} -->`,
      ].join(eol),
    )
  }
  return out
}
