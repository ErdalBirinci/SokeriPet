/**
 * Copies the newest store archive from `.output/` to `docs/download/` and writes
 * the release's version and size into the landing page markers, so the download
 * button cannot describe an older build.
 *
 *   bun run release
 */
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { applyMeta } from './release-meta'

const repo = join(import.meta.dir, '..')
const output = join(repo, '.output')
const name = 'SokeriPet-chrome.zip'
const pagePath = join(repo, 'docs/index.html')

const { version } = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))

const zips = (await readdir(output).catch(() => [] as string[])).filter((file) =>
  file.endsWith('.zip'),
)
if (zips.length === 0) {
  console.error('No archive in .output. Run `bun run zip` first.')
  process.exit(1)
}

let newest = ''
let newestAt = 0
for (const file of zips) {
  const info = await stat(join(output, file))
  if (info.mtimeMs > newestAt) {
    newestAt = info.mtimeMs
    newest = file
  }
}

await mkdir(join(repo, 'docs/download'), { recursive: true })
const target = join(repo, 'docs/download', name)
await copyFile(join(output, newest), target)
const bytes = (await stat(target)).size

const page = await readFile(pagePath, 'utf8')
const next = applyMeta(page, version, bytes)
if (next !== page) await writeFile(pagePath, next)

console.log(`published docs/download/${name} from ${newest}`)
console.log(
  `  v${version}, ${Math.round(bytes / 1024)} KB (${bytes} bytes), landing page meta written`,
)
