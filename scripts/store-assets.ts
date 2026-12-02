/**
 * Renders the Chrome Web Store artwork by drawing it on a canvas in headless
 * Chrome, so the type and the screenshots stay pixel-sharp and on-brand.
 *
 *   bun run store
 *
 * Writes three 1280x800 screenshots and a 440x280 promo tile into docs/store/.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findChrome } from './chrome'

const repo = join(import.meta.dir, '..')
const outDir = join(repo, 'docs/store')
const panelUrl = `data:image/png;base64,${(
  await readFile(join(repo, 'docs/assets/panel.png'))
).toString('base64')}`
const arenaUrl = `data:image/png;base64,${(
  await readFile(join(repo, 'docs/assets/arena.png'))
).toString('base64')}`

const assets = [
  { scene: 'shot1', file: 'screenshot-1.png', width: 1280, height: 800 },
  { scene: 'shot2', file: 'screenshot-2.png', width: 1280, height: 800 },
  { scene: 'shot3', file: 'screenshot-3.png', width: 1280, height: 800 },
  { scene: 'promo', file: 'promo-440x280.png', width: 440, height: 280 },
  { scene: 'marquee', file: 'marquee-1400x560.png', width: 1400, height: 560 },
]

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap"
      rel="stylesheet"
    />
    <style>
      html, body { margin: 0; overflow: hidden; background: #fbf9f4; }
      canvas { display: block; }
    </style>
  </head>
  <body>
    <canvas id="art"></canvas>
    <script>
      const PANEL_URL = ${JSON.stringify(panelUrl)}
      const ARENA_URL = ${JSON.stringify(arenaUrl)}
      const INK = '#131a16'
      const MUTED = '#4b5a52'
      const MINT = '#12674c'
      const SOFT = '#dcefe4'

      function load(url) {
        return new Promise(function (resolve, reject) {
          const image = new Image()
          image.onload = function () { resolve(image) }
          image.onerror = reject
          image.src = url
        })
      }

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

      function paper(ctx, width, height) {
        ctx.fillStyle = '#fbf9f4'
        ctx.fillRect(0, 0, width, height)
        const glow = ctx.createRadialGradient(width * 0.22, height * 0.24, 0, width * 0.22, height * 0.24, width * 0.7)
        glow.addColorStop(0, 'rgba(63,157,120,0.20)')
        glow.addColorStop(1, 'rgba(63,157,120,0)')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, width, height)
      }

      function frame(ctx, width, height, inset, radius) {
        ctx.strokeStyle = 'rgba(18,103,76,0.16)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(inset + 0.5, inset + 0.5, width - inset * 2 - 1, height - inset * 2 - 1, radius)
        ctx.stroke()
      }

      function gem(ctx, x, y, size) {
        ctx.fillStyle = SOFT
        ctx.beginPath()
        ctx.roundRect(x, y, size, size, size * 0.32)
        ctx.fill()
        ctx.strokeStyle = 'rgba(18,103,76,0.18)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x + 0.5, y + 0.5, size - 1, size - 1, size * 0.32)
        ctx.stroke()
        const cx = x + size / 2
        const cy = y + size / 2
        const r = size * 0.28
        const top = [cx, cy - r]
        const right = [cx + r, cy]
        const bottom = [cx, cy + r]
        const left = [cx - r, cy]
        const triangle = function (a, b, c, fill) {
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

      function brand(ctx, x, y, size) {
        gem(ctx, x, y, size)
        ctx.textBaseline = 'middle'
        ctx.font = '600 ' + Math.round(size * 0.6) + 'px Fraunces'
        ctx.fillStyle = INK
        ctx.fillText('SokeriPet', x + size + 12, y + size / 2 + 1)
        ctx.textBaseline = 'alphabetic'
      }

      function shotCard(ctx, image, x, y, width, height, radius) {
        ctx.save()
        ctx.shadowColor = 'rgba(16,32,26,0.45)'
        ctx.shadowBlur = 60
        ctx.shadowOffsetY = 26
        ctx.fillStyle = '#0e1020'
        ctx.beginPath()
        ctx.roundRect(x, y, width, height, radius)
        ctx.fill()
        ctx.restore()
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(x, y, width, height, radius)
        ctx.clip()
        ctx.drawImage(image, x, y, width, height)
        ctx.restore()
        ctx.strokeStyle = 'rgba(16,32,26,0.22)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x + 0.5, y + 0.5, width - 1, height - 1, radius)
        ctx.stroke()
      }

      function chip(ctx, x, y, width, title, caption) {
        const height = 74
        ctx.save()
        ctx.shadowColor = 'rgba(16,32,26,0.22)'
        ctx.shadowBlur = 30
        ctx.shadowOffsetY = 12
        ctx.fillStyle = '#fffdf9'
        ctx.beginPath()
        ctx.roundRect(x, y, width, height, 14)
        ctx.fill()
        ctx.restore()
        ctx.strokeStyle = 'rgba(19,26,22,0.12)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x + 0.5, y + 0.5, width - 1, height - 1, 14)
        ctx.stroke()
        ctx.fillStyle = INK
        ctx.font = '600 19px Fraunces'
        ctx.fillText(title, x + 18, y + 32)
        ctx.fillStyle = '#74817a'
        ctx.font = '400 13px Inter'
        ctx.fillText(caption, x + 18, y + 54)
      }

      function kicker(ctx, x, y, text) {
        ctx.fillStyle = MINT
        ctx.font = '600 12px Inter'
        ctx.letterSpacing = '2px'
        ctx.fillText(text, x, y)
        ctx.letterSpacing = '0px'
      }

      function headline(ctx, x, y, lines, size) {
        ctx.fillStyle = INK
        ctx.font = '500 ' + size + 'px Fraunces'
        let cursor = y
        for (const line of wrap(ctx, lines, 620)) {
          ctx.fillText(line, x, cursor)
          cursor += size * 1.08
        }
        return cursor
      }

      function sub(ctx, x, y, text, width) {
        ctx.fillStyle = MUTED
        ctx.font = '400 18px Inter'
        let cursor = y
        for (const line of wrap(ctx, text, width)) {
          ctx.fillText(line, x, cursor)
          cursor += 29
        }
        return cursor
      }

      function stat(ctx, x, y, value, caption) {
        ctx.fillStyle = INK
        ctx.font = '500 40px Fraunces'
        ctx.fillText(value, x, y)
        ctx.fillStyle = '#74817a'
        ctx.font = '400 14px Inter'
        ctx.fillText(caption, x, y + 26)
      }

      function footnote(ctx, x, y, text) {
        ctx.fillStyle = MINT
        ctx.font = '500 13px Inter'
        ctx.letterSpacing = '1.4px'
        ctx.fillText(text, x, y)
        ctx.letterSpacing = '0px'
      }

      async function setup(width, height) {
        await Promise.all([
          document.fonts.load('600 22px Fraunces'),
          document.fonts.load('600 19px Fraunces'),
          document.fonts.load('500 54px Fraunces'),
          document.fonts.load('400 18px Inter'),
          document.fonts.load('500 13px Inter'),
          document.fonts.load('600 12px Inter'),
        ])
        await document.fonts.ready
        const canvas = document.getElementById('art')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        paper(ctx, width, height)
        return ctx
      }

      async function shot1() {
        const ctx = await setup(1280, 800)
        const panel = await load(PANEL_URL)
        frame(ctx, 1280, 800, 28, 20)
        brand(ctx, 72, 56, 34)
        kicker(ctx, 72, 176, 'CHROME SIDE PANEL')
        const after = headline(ctx, 72, 236, 'Your glucose curve is a dungeon.', 54)
        sub(ctx, 72, after + 34, "Every minute inside your target range charges the knight's shield and strike power.", 560)
        footnote(ctx, 72, 716, 'LOCAL-ONLY · NO ACCOUNTS · NO NETWORK REQUESTS')
        shotCard(ctx, panel, 852, 26, 356, 748, 18)
      }

      async function shot2() {
        const ctx = await setup(1280, 800)
        const panel = await load(PANEL_URL)
        frame(ctx, 1280, 800, 28, 20)
        brand(ctx, 72, 56, 34)
        kicker(ctx, 72, 176, 'THE SUGAR CAVERN')
        const after = headline(ctx, 72, 236, 'Every fifth floor is an Elder boss.', 54)
        sub(ctx, 72, after + 34, 'Double health, double XP. A broken shield means a retreat and a comeback bonus, never lost progress.', 540)
        footnote(ctx, 72, 716, 'FLOORS · BOSSES · SIX BADGES')
        shotCard(ctx, panel, 852, 26, 356, 748, 18)
        chip(ctx, 72, 452, 330, 'Elder boss', 'double health, double XP')
      }

      async function shot3() {
        const ctx = await setup(1280, 800)
        const panel = await load(PANEL_URL)
        frame(ctx, 1280, 800, 28, 20)
        brand(ctx, 72, 56, 34)
        kicker(ctx, 72, 176, 'KEPT ON THE REAL DAY')
        const after = headline(ctx, 72, 236, 'A daily goal you can actually keep.', 54)
        sub(ctx, 72, after + 34, '120 in-range minutes pay once a day, keyed to the wall clock. The last 24 hours sit under the bars.', 540)
        footnote(ctx, 72, 716, 'DAILY GOAL · 24-HOUR HISTORY · NO PENALTIES')
        shotCard(ctx, panel, 852, 26, 356, 748, 18)
        stat(ctx, 72, 486, '120 min', 'in range to meet the goal')
        stat(ctx, 306, 486, '24 h', 'of history under the bars')
      }

      async function promo() {
        const ctx = await setup(440, 280)
        const arena = await load(ARENA_URL)
        frame(ctx, 440, 280, 14, 14)
        brand(ctx, 32, 26, 28)
        ctx.fillStyle = INK
        ctx.font = '500 30px Fraunces'
        ctx.fillText('In range', 32, 128)
        ctx.fillText('is progress.', 32, 162)
        footnote(ctx, 32, 244, 'CHROME SIDE PANEL')
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(228, 92, 180, 112, 10)
        ctx.clip()
        ctx.drawImage(arena, 228, 92, 180, 112)
        ctx.restore()
        ctx.strokeStyle = 'rgba(16,32,26,0.22)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(228.5, 92.5, 179, 111, 10)
        ctx.stroke()
      }

      async function marquee() {
        const ctx = await setup(1400, 560)
        const panel = await load(PANEL_URL)
        const arena = await load(ARENA_URL)
        frame(ctx, 1400, 560, 24, 22)
        brand(ctx, 60, 46, 34)
        kicker(ctx, 60, 148, 'CHROME SIDE PANEL · MANIFEST V3')
        ctx.fillStyle = INK
        ctx.font = '500 58px Fraunces'
        ctx.fillText('In range', 60, 222)
        ctx.fillText('is progress.', 60, 282)
        sub(ctx, 60, 322, 'Every minute inside your target band charges a pixel-art knight who auto-battles sugar monsters while you get on with your day.', 500)
        footnote(ctx, 60, 508, 'LOCAL BY DEFAULT · NO ACCOUNTS · NO NETWORK REQUESTS')
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(632, 84, 440, 260, 14)
        ctx.clip()
        ctx.drawImage(arena, 632, 84, 440, 260)
        ctx.restore()
        ctx.strokeStyle = 'rgba(16,32,26,0.22)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(632.5, 84.5, 439, 259, 14)
        ctx.stroke()
        footnote(ctx, 632, 390, 'THE SUGAR CAVERN')
        shotCard(ctx, panel, 1120, 84, 200, 420, 14)
      }

      const scenes = {
        shot1: shot1,
        shot2: shot2,
        shot3: shot3,
        promo: promo,
        marquee: marquee,
      }
      const draw = scenes[location.hash.slice(1)]
      if (draw) {
        draw().then(function () { document.title = 'ready' }).catch(function (error) { document.title = 'failed: ' + error.message })
      }
    </script>
  </body>
</html>
`

const chrome = await findChrome()
if (!chrome) {
  console.error('No Chrome found. Set CHROME_PATH to the browser binary.')
  process.exit(1)
}

await mkdir(outDir, { recursive: true })
const work = await mkdtemp(join(tmpdir(), 'sokeri-store-'))
const page = join(work, 'art.html')
await writeFile(page, html)

try {
  for (const asset of assets) {
    const target = join(outDir, asset.file)
    const render = Bun.spawn(
      [
        chrome,
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${asset.width},${asset.height}`,
        '--virtual-time-budget=5000',
        `--user-data-dir=${join(work, 'profile-' + asset.scene)}`,
        '--no-first-run',
        '--no-default-browser-check',
        `--screenshot=${target}`,
        `file:///${page.replace(/\\/g, '/')}#${asset.scene}`,
      ],
      { stdout: 'ignore', stderr: 'pipe' },
    )
    const code = await render.exited
    if (code !== 0) {
      console.error(await new Response(render.stderr).text())
      throw new Error(`${asset.scene} exited with ${code}`)
    }
    const png = await readFile(target)
    const width = png.readUInt32BE(16)
    const height = png.readUInt32BE(20)
    if (width !== asset.width || height !== asset.height) {
      throw new Error(`${asset.file}: expected ${asset.width}x${asset.height}, got ${width}x${height}`)
    }
    console.log(`wrote docs/store/${asset.file} (${width}x${height})`)
  }
} finally {
  await rm(work, { recursive: true, force: true }).catch(() => {})
}
