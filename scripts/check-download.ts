/**
 * Guards the landing page's download: the archive it serves must be the one this
 * build produces, and the version and size it quotes must describe that archive.
 *
 *   bun run build && bun run zip && bun run download:check
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readMeta, renderMeta, type MetaName } from './release-meta'

const repo = join(import.meta.dir, '..')
const publishedPath = join(repo, 'docs/download/SokeriPet-chrome.zip')
const { version } = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))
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
for (const name of ['hero', 'install'] as MetaName[]) {
  const quoted = readMeta(page, name)
  const expected =
    published && quoted ? renderMeta(name, version, published.length) : null
  check(
    `Page ${name} meta is generated from this release`,
    Boolean(quoted) && quoted === expected,
    quoted
      ? `"${quoted}"${quoted === expected ? '' : ` should be "${expected}"`}`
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
