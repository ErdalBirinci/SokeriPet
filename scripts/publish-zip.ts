/**
 * Copies the archive this version produces from `.output/` to `docs/download/`
 * and writes the release's version and size into the landing page markers, so
 * the download button cannot describe an older build.
 *
 *   bun run release
 */
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { applyMeta, storeHref } from './release-meta'

const repo = join(import.meta.dir, '..')
const output = join(repo, '.output')
const name = 'SokeriPet-chrome.zip'
const pagePath = join(repo, 'docs/index.html')

const pkg = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8'))
const version: string = pkg.version
const storeUrl: string = pkg.storeUrl ?? ''

const archive = `browser-extension-${version}-chrome.zip`
const source = join(output, archive)

if (!(await stat(source).catch(() => null))) {
  console.error(
    `.output/${archive} is missing. Run \`bun run zip\` for version ${version} first, ` +
      `or bump "version" in package.json to match the archive you want to publish.`,
  )
  process.exit(1)
}

await mkdir(join(repo, 'docs/download'), { recursive: true })
const target = join(repo, 'docs/download', name)
await copyFile(source, target)
const bytes = (await stat(target)).size

const page = await readFile(pagePath, 'utf8')
const next = applyMeta(page, { version, bytes, storeUrl })
if (next !== page) await writeFile(pagePath, next)

console.log(`published docs/download/${name} from ${archive}`)
console.log(
  `  v${version}, ${Math.round(bytes / 1024)} KB (${bytes} bytes), landing page meta written`,
)
console.log(
  storeHref(storeUrl)
    ? `  hero links the Chrome Web Store listing (${storeUrl})`
    : '  hero offers the ZIP download (storeUrl is empty in package.json)',
)
