/**
 * Draws the 1200x630 social card into docs/assets/og.png.
 *
 * The card is painted on a canvas so the shipped image and this file cannot
 * drift apart. Headless Chrome renders the page and writes the screenshot, which
 * keeps the webfonts and the shadow blur identical to the site.
 *
 *   bun run og
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashFile, sha256 } from './og-hash'

const WIDTH = 1200
const HEIGHT = 630
const repo = join(import.meta.dir, '..')
const arena = await readFile(join(repo, 'docs/assets/arena.png'))
const arenaUrl = `data:image/png;base64,${arena.toString('base64')}`

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500&display=swap"
      rel="stylesheet"
    />
    <style>
      html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #fbf9f4; }
      canvas { display: block; }
    </style>
  </head>
  <body>
    <canvas id="card" width="${WIDTH}" height="${HEIGHT}"></canvas>
    <script>
      const arenaUrl = ${JSON.stringify(arenaUrl)}
      const INK = '#131a16'
      const MUTED = '#4b5a52'
      const MINT = '#12674c'

      function wrap(ctx, text, maxWidth) {
        const lines = []
        let line = ''
        for (const word of text.split(' ')) {
          const next = line ? line + ' ' + word : word
          if (ctx.measureText(next).width > maxWidth && line) {
            lines.push(line)
            line = word
          } else {
            line = next
          }
        }
        if (line) lines.push(line)
        return lines
      }

      function diamond(ctx, cx, cy, r) {
        const top = [cx, cy - r]
        const right = [cx + r, cy]
        const bottom = [cx, cy + r]
        const left = [cx - r, cy]
        const triangle = (a, b, c, fill) => {
          ctx.fillStyle = fill
          ctx.beginPath()
          ctx.moveTo(a[0], a[1])
          ctx.lineTo(b[0], b[1])
          ctx.lineTo(c[0], c[1])
          ctx.closePath()
          ctx.fill()
        }
        triangle(top, right, bottom, MINT)
        triangle(left, top, bottom, MINT)
        triangle(top, right, [cx, cy], '#3f9d78')
        triangle([cx, cy], right, bottom, '#0c4c38')
      }

      async function draw() {
        await Promise.all([
          document.fonts.load('600 26px Fraunces'),
          document.fonts.load('500 60px Fraunces'),
          document.fonts.load('400 19px Inter'),
          document.fonts.load('500 13px Inter'),
        ])
        await document.fonts.ready

        const shot = new Image()
        shot.src = arenaUrl
        await shot.decode()

        const canvas = document.getElementById('card')
        const ctx = canvas.getContext('2d')

        ctx.fillStyle = '#fbf9f4'
        ctx.fillRect(0, 0, ${WIDTH}, ${HEIGHT})

        const glow = ctx.createRadialGradient(340, 190, 0, 340, 190, 640)
        glow.addColorStop(0, 'rgba(63,157,120,0.22)')
        glow.addColorStop(1, 'rgba(63,157,120,0)')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, ${WIDTH}, ${HEIGHT})

        ctx.strokeStyle = 'rgba(18,103,76,0.16)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(24.5, 24.5, ${WIDTH - 49}, ${HEIGHT - 49}, 22)
        ctx.stroke()

        const markX = 64
        const markY = 64
        const markSize = 40
        ctx.fillStyle = '#dcefe4'
        ctx.beginPath()
        ctx.roundRect(markX, markY, markSize, markSize, 13)
        ctx.fill()
        ctx.strokeStyle = 'rgba(18,103,76,0.18)'
        ctx.beginPath()
        ctx.roundRect(markX + 0.5, markY + 0.5, markSize - 1, markSize - 1, 13)
        ctx.stroke()
        diamond(ctx, markX + markSize / 2, markY + markSize / 2, 11)

        ctx.textBaseline = 'middle'
        ctx.font = '600 26px Fraunces'
        ctx.fillStyle = INK
        ctx.fillText('SokeriPet', markX + markSize + 12, markY + markSize / 2 + 1)

        ctx.textBaseline = 'alphabetic'
        ctx.font = '500 60px Fraunces'
        ctx.fillStyle = INK
        let y = 262
        for (const line of wrap(ctx, 'Your glucose curve is a dungeon.', 540)) {
          ctx.fillText(line, 64, y)
          y += 64
        }

        ctx.font = '400 19px Inter'
        ctx.fillStyle = MUTED
        y += 22
        for (const line of wrap(ctx, "Pixel-art idle RPG for Chrome's side panel. Stay in range and the knight keeps swinging.", 420)) {
          ctx.fillText(line, 64, y)
          y += 30
        }

        ctx.font = '500 13px Inter'
        ctx.fillStyle = MINT
        ctx.letterSpacing = '1.5px'
        ctx.fillText('LOCAL-ONLY \\u00b7 NO ACCOUNTS \\u00b7 NO NETWORK', 64, y + 26)
        ctx.letterSpacing = '0px'

        const imageX = 660
        const imageY = 167
        const imageW = 476
        const imageH = 296
        ctx.save()
        ctx.shadowColor = 'rgba(16,32,26,0.45)'
        ctx.shadowBlur = 60
        ctx.shadowOffsetY = 26
        ctx.fillStyle = '#0e1020'
        ctx.beginPath()
        ctx.roundRect(imageX, imageY, imageW, imageH, 16)
        ctx.fill()
        ctx.restore()

        ctx.save()
        ctx.beginPath()
        ctx.roundRect(imageX, imageY, imageW, imageH, 16)
        ctx.clip()
        ctx.drawImage(shot, imageX, imageY, imageW, imageH)
        ctx.restore()

        ctx.strokeStyle = 'rgba(16,32,26,0.22)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(imageX + 0.5, imageY + 0.5, imageW - 1, imageH - 1, 16)
        ctx.stroke()

        document.title = 'ready'
      }

      draw().catch((error) => {
        document.title = 'failed: ' + error.message
      })
    </script>
  </body>
</html>
`

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA &&
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((path): path is string => Boolean(path))

let chrome = ''
for (const path of candidates) {
  if (await Bun.file(path).exists()) {
    chrome = path
    break
  }
}
if (!chrome) {
  console.error('No Chrome found. Set CHROME_PATH to the browser binary.')
  process.exit(1)
}

const work = await mkdtemp(join(tmpdir(), 'sokeri-og-'))
const page = join(work, 'card.html')
const out = join(repo, 'docs/assets/og.png')
await writeFile(page, html)

try {
  const render = Bun.spawn(
    [
      chrome,
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${WIDTH},${HEIGHT}`,
      '--virtual-time-budget=5000',
      `--user-data-dir=${join(work, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      `--screenshot=${out}`,
      `file:///${page.replace(/\\/g, '/')}`,
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  )
  const code = await render.exited
  if (code !== 0) {
    console.error(await new Response(render.stderr).text())
    throw new Error(`chrome exited with ${code}`)
  }

  const png = await readFile(out)
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  console.log(`wrote docs/assets/og.png (${width}x${height}, ${png.byteLength} bytes)`)
  if (width !== WIDTH || height !== HEIGHT) {
    throw new Error(`expected ${WIDTH}x${HEIGHT}, got ${width}x${height}`)
  }

  // Stamp which inputs produced this exact file, so CI can tell a current card
  // from one drawn before the script or the arena shot changed.
  const stamp = {
    image: sha256(png),
    sources: {
      'docs/assets/arena.png': await hashFile(join(repo, 'docs/assets/arena.png')),
      'scripts/make-og.ts': await hashFile(join(import.meta.dir, 'make-og.ts')),
    },
  }
  await writeFile(
    join(repo, 'docs/assets/og.sha256'),
    `${JSON.stringify(stamp, null, 2)}\n`,
  )
} finally {
  await rm(work, { recursive: true, force: true })
}
