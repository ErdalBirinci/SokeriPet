/**
 * The landing page quotes the release twice (version and archive size). Both
 * quotes live between marker comments and are written by `bun run release`, so a
 * version bump can never leave the download button describing an older build.
 */

export type MetaName = 'hero' | 'install'

const NAMES: MetaName[] = ['hero', 'install']

/** What the page should say for one marker, given the archive that is served. */
export function renderMeta(name: MetaName, version: string, bytes: number): string {
  const kb = Math.round(bytes / 1024)
  return name === 'hero'
    ? `v${version} · ${kb} KB ZIP · unpacked extension, Chrome 116 or newer`
    : `v${version} · ${kb} KB · Chrome 116+`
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

/** Rewrites both marker blocks, keeping the page's own indentation and newlines. */
export function applyMeta(html: string, version: string, bytes: number): string {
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
        `${indent}${renderMeta(name, version, bytes)}`,
        `${indent}<!-- /release:${name} -->`,
      ].join(eol),
    )
  }
  return out
}
