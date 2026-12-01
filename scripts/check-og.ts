/**
 * Fails when docs/assets/og.png is not the card `bun run og` drew from the
 * current script and arena screenshot.
 *
 * The check runs on the committed bytes instead of re-rendering, so it does not
 * depend on a browser, webfonts or the platform's text rasteriser.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { hashFile, sha256 } from './og-hash'

const repo = join(import.meta.dir, '..')
const image = await readFile(join(repo, 'docs/assets/og.png'))
const stamp = JSON.parse(
  await readFile(join(repo, 'docs/assets/og.sha256'), 'utf8'),
) as { image: string; sources: Record<string, string> }

const problems: string[] = []

if (sha256(image) !== stamp.image) {
  problems.push('docs/assets/og.png is not the image the script last produced')
}

for (const [path, expected] of Object.entries(stamp.sources)) {
  const actual = await hashFile(join(repo, path))
  if (actual !== expected) problems.push(`${path} changed after the card was drawn`)
}

const width = image.readUInt32BE(16)
const height = image.readUInt32BE(20)
if (width !== 1200 || height !== 630) {
  problems.push(`expected a 1200x630 card, found ${width}x${height}`)
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`x ${problem}`)
  console.error('Run `bun run og` and commit the result.')
  process.exit(1)
}

console.log(`og.png is current (${width}x${height}, ${image.byteLength} bytes)`)
