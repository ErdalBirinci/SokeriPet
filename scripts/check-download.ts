/**
 * Guards the landing page's download: the archive it serves must be the one this
 * build produces, the version and size it quotes must describe that archive,
 * and the call to action must match whether the listing exists yet.
 *
 *   bun run build && bun run zip && bun run download:check
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  readMeta,
  renderMeta,
  storeHref,
  type MetaName,
  type Release,
} from './release-meta'

const repo = join(import.meta.dir, '..')
const publishedPath = join(repo, 'docs/download/SokeriPet-chrome.zip')
const pkg = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))
const version: string = pkg.version
const storeUrl: string = pkg.storeUrl ?? ''
const freshPath = join(repo, '.output', `browser-extension-${version}-chrome.zip`)

const failures: string[] = []
const check = (name: string, pass: boolean, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!pass) failures.push(name)
}

const sha = (bytes: Uint8Array) =>
  new Bun.CryptoHasher('sha256').update(bytes).digest('hex').slice(0, 12)

const fresh = await readFile(freshPath).catch(() => null)
const published = await readFile(publishedPath).catch(() => null)

check(
  'Fresh archive exists',
  Boolean(fresh),
  fresh ? `${freshPath} (${sha(fresh)})` : `${freshPath} is missing — run the build and the zip`,
)
check(
  'The served archive exists',
  Boolean(published),
  published ? `${sha(published)}` : 'docs/download/SokeriPet-chrome.zip is missing',
)
check(
  'Download is the archive this build produces',
  Boolean(fresh && published && fresh.equals(published)),
  fresh && published
    ? `${fresh.length} bytes, sha256 ${sha(fresh)} vs ${sha(published)}`
    : 'cannot compare',
)

const page = await readFile(join(repo, 'docs/index.html'), 'utf8').catch(() => '')
const release: Release = {
  version,
  bytes: published?.length ?? 0,
  storeUrl,
}
check(
  'Store URL is empty or a real https listing',
  !storeUrl.trim() || Boolean(storeHref(storeUrl)),
  storeUrl.trim()
    ? `package.json storeUrl is ${JSON.stringify(storeUrl)}`
    : 'empty, so the hero offers the ZIP',
)
for (const name of ['hero', 'install', 'cta'] as MetaName[]) {
  const quoted = readMeta(page, name)
  const expected =
    published && quoted ? renderMeta(name, release) : null
  check(
    `Page ${name} block is generated from this release`,
    Boolean(quoted) && quoted === expected,
    quoted
      ? quoted === expected
        ? name === 'cta'
          ? quoted
          : `"${quoted}"`
        : `"${quoted}" should be "${expected}"`
      : 'the release marker is missing from docs/index.html',
  )
}

if (failures.length > 0) {
  console.error(
    `\n${failures.length} download check(s) failed. Run \`bun run release\` and commit docs/.`,
  )
  process.exit(1)
}
console.log('\nDownload is current.')
