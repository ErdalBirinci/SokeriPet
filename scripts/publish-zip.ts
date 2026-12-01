/**
 * Copies the newest store archive from `.output/` to `docs/download/` so the
 * landing page can offer it directly from GitHub Pages.
 *
 *   bun run release
 */
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

const repo = join(import.meta.dir, '..')
const output = join(repo, '.output')
const name = 'SokeriPet-chrome.zip'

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
const size = (await stat(target)).size
console.log(
  `published docs/download/${name} from ${newest} (${Math.round(size / 1024)} KB)`,
)
