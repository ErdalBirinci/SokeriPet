import { crestFor } from './engine'
import type { GameState, HeroMode, MonsterKind, MonsterState } from './types'

const ARENA_WIDTH = 224
const ARENA_HEIGHT = 132
const GROUND = 108
const HERO_X = 58
const MONSTER_X = 148

type Ctx = CanvasRenderingContext2D

export type Floater = {
  text: string
  x: number
  y: number
  at: number
  color: string
}

export type RenderInput = {
  state: GameState
  /** wall clock in ms, used for animation only */
  now: number
  floaters: Floater[]
  /** wall clock timestamps of the last strike / last hit received */
  strikeAt: number
  hitAt: number
  /** holds every loop animation still for prefers-reduced-motion */
  calm?: boolean
}

const P = {
  outline: '#0f0a1e',
  ink: '#191028',
  sky: ['#150f2e', '#191233', '#1d153c', '#221845', '#271c4d'],
  star: '#f2e9ff',
  starDim: '#443577',
  stone: '#1b1338',
  stoneEdge: '#2e2358',
  floor: '#241c44',
  floorEdge: '#4a397f',
  gold: '#ffc857',
  goldDeep: '#c98a2b',
  mint: '#7ce3c0',
  mintDeep: '#3fa88c',
  rose: '#ff7aa8',
  sky_blue: '#7cc4ff',
  steel: '#e9f3fb',
  skin: '#f7cba4',
  skinShade: '#d19a71',
  cape: '#3b2a6e',
  white: '#ffffff',
} as const

/** One rim colour per crest tier, earned as the knight levels up. */
const CRESTS = ['#7ce3c0', '#8fffe0', '#ffd166', '#ff9d4d', '#c9a4ff']

function rect(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  const x0 = Math.round(x)
  const y0 = Math.round(y)
  const x1 = Math.round(x + w)
  const y1 = Math.round(y + h)
  if (x1 <= x0 || y1 <= y0) return
  c.fillStyle = color
  c.fillRect(x0, y0, x1 - x0, y1 - y0)
}

function ellipseRows(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  const rx = w / 2
  const ry = h / 2
  const cx = x + rx
  const cy = y + ry
  const top = Math.round(y)
  c.fillStyle = color
  for (let row = 0; row < Math.round(h); row++) {
    const dy = (row + 0.5 - (cy - top)) / ry
    if (Math.abs(dy) >= 1) continue
    const half = rx * Math.sqrt(1 - dy * dy)
    const x0 = Math.round(cx - half)
    const x1 = Math.round(cx + half)
    if (x1 > x0) c.fillRect(x0, top + row, x1 - x0, 1)
  }
}

function blob(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  outline: string = P.outline,
): void {
  ellipseRows(c, x - 1, y - 1, w + 2, h + 2, outline)
  ellipseRows(c, x, y, w, h, color)
}

function spike(
  c: Ctx,
  x: number,
  baseY: number,
  w: number,
  h: number,
  color: string,
): void {
  for (let row = 0; row < h; row++) {
    const t = (row + 1) / h
    const width = Math.max(1, Math.round(w * t))
    c.fillStyle = color
    c.fillRect(Math.round(x + (w - width) / 2), baseY - h + row, width, 1)
  }
}

function spikeDown(
  c: Ctx,
  x: number,
  topY: number,
  w: number,
  h: number,
  color: string,
): void {
  for (let row = 0; row < h; row++) {
    const t = (h - row) / h
    const width = Math.max(1, Math.round(w * t))
    c.fillStyle = color
    c.fillRect(Math.round(x + (w - width) / 2), topY + row, width, 1)
  }
}

function alpha(hex: string, value: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${value})`
}

const GLYPHS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '-': ['000', '000', '111', '000', '000'],
  '+': ['000', '010', '111', '010', '000'],
  '!': ['010', '010', '010', '000', '010'],
  'X': ['101', '101', '010', '101', '101'],
  'Z': ['111', '001', '010', '100', '111'],
  'M': ['101', '111', '111', '101', '101'],
  'I': ['111', '010', '010', '010', '111'],
  'S': ['111', '100', '111', '001', '111'],
  'L': ['100', '100', '100', '100', '111'],
  'V': ['101', '101', '101', '101', '010'],
}

export function tinyWidth(text: string): number {
  return text.length * 4 - 1
}

function tinyText(c: Ctx, text: string, x: number, y: number, color: string): void {
  let cx = Math.round(x)
  const top = Math.round(y)
  c.fillStyle = color
  for (const raw of text.toUpperCase()) {
    const glyph = GLYPHS[raw]
    if (glyph) {
      for (let row = 0; row < 5; row++) {
        const line = glyph[row]!
        for (let col = 0; col < 3; col++) {
          if (line[col] === '1') c.fillRect(cx + col, top + row, 1, 1)
        }
      }
    }
    cx += 4
  }
}

function drawBackdrop(c: Ctx, now: number): void {
  P.sky.forEach((color, index) => {
    rect(c, 0, index * 22, ARENA_WIDTH, 22, color)
  })

  for (let i = 0; i < 44; i++) {
    const x = (i * 73 + 11) % ARENA_WIDTH
    const y = (i * 41 + 7) % 78
    const twinkle = Math.sin(now / 640 + i * 1.7) > 0.35
    rect(c, x, y, 1, 1, twinkle ? P.star : P.starDim)
  }

  rect(c, 0, 0, 15, GROUND, P.stone)
  rect(c, 14, 0, 2, GROUND, P.stoneEdge)
  rect(c, ARENA_WIDTH - 15, 0, 15, GROUND, P.stone)
  rect(c, ARENA_WIDTH - 16, 0, 2, GROUND, P.stoneEdge)

  for (let i = 0; i < 6; i++) {
    const x = 20 + i * 36
    const height = 8 + ((i * 7) % 9)
    spikeDown(c, x, 0, 7, height, P.stone)
    spikeDown(c, x + 3, 0, 4, height + 6, P.stoneEdge)
  }

  spike(c, 22, GROUND, 11, 26, '#372a66')
  spike(c, 27, GROUND, 8, 36, '#4d3a8c')
  spike(c, 30, GROUND, 4, 20, alpha(P.sky_blue, 0.55))

  spike(c, 196, GROUND, 12, 30, '#372a66')
  spike(c, 199, GROUND, 8, 40, '#4d3a8c')
  spike(c, 201, GROUND, 4, 22, alpha(P.rose, 0.4))

  rect(c, 0, GROUND, ARENA_WIDTH, ARENA_HEIGHT - GROUND, P.floor)
  rect(c, 0, GROUND, ARENA_WIDTH, 1, P.floorEdge)
  rect(c, 0, GROUND + 9, ARENA_WIDTH, 1, '#1d1538')
  for (let x = 6; x < ARENA_WIDTH; x += 15) {
    rect(c, x, GROUND + 4, 1, 6, '#1c1536')
    rect(c, x + 7, GROUND + 12, 1, ARENA_HEIGHT - GROUND - 12, '#1c1536')
  }
  for (let i = 0; i < 22; i++) {
    const x = (i * 47 + 5) % ARENA_WIDTH
    const y = GROUND + 6 + ((i * 13) % 16)
    rect(c, x, y, 2, 1, '#332858')
  }

  torch(c, 20, now, 0)
  torch(c, ARENA_WIDTH - 20, now, 2)
  torch(c, 112, now, 4)
}

function torch(c: Ctx, x: number, now: number, seed: number): void {
  const flicker = Math.sin(now / 130 + seed) * 1.5 + Math.sin(now / 61 + seed * 2)
  rect(c, x - 1, GROUND - 17, 3, 17, '#35285f')
  rect(c, x - 2, GROUND - 19, 5, 3, '#523e88')
  ellipseRows(c, x - 15, GROUND - 44, 30, 30, alpha('#ffc857', 0.05))
  ellipseRows(c, x - 9, GROUND - 36, 18, 22, alpha('#ffb347', 0.07))
  blob(c, x - 3, GROUND - 27 + flicker, 7, 9, '#ff9d4d', '#ffd166')
  blob(c, x - 2, GROUND - 25 + flicker, 4, 5, '#ffeaa8', '#ffd166')
}

function drawHero(
  c: Ctx,
  cx: number,
  baseY: number,
  mode: HeroMode,
  striking: boolean,
  now: number,
  level: number,
): void {
  if (mode === 'hypo') {
    drawSleepingHero(c, cx, baseY, now)
    return
  }

  const bob = striking ? 0 : Math.round(Math.sin(now / 300))
  const y = baseY + bob
  const hyper = mode === 'hyper'
  const armor = hyper ? '#ffb28a' : P.mint
  const armorDark = hyper ? '#c25a3f' : P.mintDeep
  const plume = hyper ? '#ffd166' : P.rose

  ellipseRows(c, cx - 11, baseY - 4, 22, 5, 'rgba(8,5,18,0.5)')

  if (hyper) {
    for (let i = 0; i < 7; i++) {
      const angle = now / 160 + i * 0.9
      const px = cx + Math.cos(angle) * 17
      const py = baseY - 20 + Math.sin(angle * 1.4) * 14
      rect(c, px, py, 2, 2, i % 2 ? alpha('#ff9d4d', 0.8) : alpha('#ffd166', 0.7))
    }
  }

  blob(c, cx - 11, y - 25, 9, 18, P.cape)
  rect(c, cx - 12, y - 20, 2, 12, alpha('#7c5cd6', 0.5))

  blob(c, cx - 15, y - 21, 10, 14, P.gold)
  blob(c, cx - 14, y - 20, 8, 12, '#5fe0ff')
  rect(c, cx - 13, y - 17, 6, 1, alpha(P.white, 0.6))

  rect(c, cx - 6, y - 10, 5, 9, armorDark)
  rect(c, cx + 1, y - 10, 5, 9, armorDark)
  rect(c, cx - 7, y - 2, 6, 2, P.outline)
  rect(c, cx + 1, y - 2, 6, 2, P.outline)

  blob(c, cx - 7, y - 22, 15, 14, armor)
  rect(c, cx - 7, y - 11, 14, 2, P.gold)
  // The crest rim is the cosmetic the level tier unlocks.
  rect(c, cx - 5, y - 14, 10, 1, CRESTS[crestFor(level)]!)
  rect(c, cx - 2, y - 17, 4, 2, alpha(P.white, 0.35))

  rect(c, cx - 2, y - 25, 5, 3, P.skinShade)
  blob(c, cx - 5, y - 32, 11, 10, P.skin)
  blob(c, cx - 6, y - 35, 13, 7, armorDark)
  rect(c, cx - 6, y - 31, 13, 2, armor)
  rect(c, cx - 1, y - 38, 3, 4, plume)

  if (striking) {
    rect(c, cx - 3, y - 29, 2, 2, P.ink)
    rect(c, cx + 2, y - 29, 2, 2, P.ink)
  } else {
    rect(c, cx - 3, y - 29, 2, 3, P.ink)
    rect(c, cx + 2, y - 29, 2, 3, P.ink)
  }

  if (striking) {
    rect(c, cx + 7, y - 18, 17, 2, P.steel)
    rect(c, cx + 24, y - 19, 2, 4, P.white)
    rect(c, cx + 6, y - 20, 2, 6, P.gold)
    for (let i = 0; i < 7; i++) {
      rect(c, cx + 10 + i * 3, y - 22 + i, 2, 1, alpha(P.white, 0.45 - i * 0.05))
    }
  } else {
    rect(c, cx + 8, y - 34, 2, 17, P.steel)
    rect(c, cx + 6, y - 19, 6, 2, P.gold)
    rect(c, cx + 8, y - 34, 1, 17, alpha(P.white, 0.7))
  }
}

function drawSleepingHero(c: Ctx, cx: number, baseY: number, now: number): void {
  ellipseRows(c, cx - 10, baseY - 4, 24, 5, 'rgba(8,5,18,0.5)')
  ellipseRows(c, cx - 22, baseY - 44, 34, 34, alpha(P.sky_blue, 0.06))

  blob(c, cx - 17, baseY - 15, 27, 12, '#6fb6c9')
  blob(c, cx - 19, baseY - 18, 10, 14, P.gold)
  blob(c, cx - 18, baseY - 17, 8, 12, '#5fe0ff')

  blob(c, cx + 6, baseY - 18, 12, 11, P.skin)
  rect(c, cx + 9, baseY - 13, 3, 1, P.ink)
  rect(c, cx + 14, baseY - 13, 2, 1, P.ink)
  blob(c, cx + 5, baseY - 22, 13, 6, P.mintDeep)
  rect(c, cx + 17, baseY - 17, 4, 2, '#bfe6ff')

  const puff = Math.floor(now / 620) % 3
  for (let i = 0; i <= puff; i++) {
    tinyText(
      c,
      'Z',
      cx + 16 + i * 5,
      baseY - 30 - i * 7,
      alpha('#a9d8ff', 0.85 - i * 0.15),
    )
  }
}

/** Keeps the health bar hugging each silhouette instead of floating high. */
const BAR_OFFSET: Record<MonsterKind, number> = {
  slime: 34,
  bat: 48,
  wraith: 46,
  golem: 42,
  dragon: 56,
}

function drawMonster(
  c: Ctx,
  cx: number,
  baseY: number,
  monster: MonsterState,
  now: number,
  flash: number,
): void {
  const bob = Math.round(Math.sin(now / 320 + 1) * 2)
  ellipseRows(c, cx - 15, baseY - 4, 30, 5, 'rgba(8,5,18,0.5)')

  switch (monster.kind) {
    case 'slime': {
      const squash = Math.round(Math.sin(now / 280) * 2)
      const w = 32 + squash
      const h = 23 - squash
      const top = baseY - h - 2 + bob
      blob(c, cx - w / 2, top, w, h, '#79e6b8')
      blob(c, cx - 9, top + 2, 8, 5, '#c8ffe6')
      rect(c, cx - 9, top + 8, 4, 5, P.ink)
      rect(c, cx + 5, top + 8, 4, 5, P.ink)
      rect(c, cx - 8, top + 9, 1, 1, P.white)
      rect(c, cx + 6, top + 9, 1, 1, P.white)
      rect(c, cx - 4, top + 17, 8, 2, P.ink)
      rect(c, cx - 13, baseY - 3, 3, 3, '#79e6b8')
      break
    }
    case 'bat': {
      const flap = Math.sin(now / 130) > 0 ? -5 : 1
      blob(c, cx - 24, baseY - 30 + flap + bob, 15, 10, '#9d7bef')
      blob(c, cx + 10, baseY - 30 + flap + bob, 15, 10, '#9d7bef')
      blob(c, cx - 9, baseY - 33 + bob, 18, 18, '#6f4bc4')
      rect(c, cx - 7, baseY - 38 + bob, 3, 5, '#6f4bc4')
      rect(c, cx + 4, baseY - 38 + bob, 3, 5, '#6f4bc4')
      rect(c, cx - 6, baseY - 28 + bob, 3, 3, '#ffe066')
      rect(c, cx + 3, baseY - 28 + bob, 3, 3, '#ffe066')
      rect(c, cx - 4, baseY - 20 + bob, 2, 3, '#f6f2ff')
      rect(c, cx + 2, baseY - 20 + bob, 2, 3, '#f6f2ff')
      break
    }
    case 'wraith': {
      blob(c, cx - 12, baseY - 36 + bob, 24, 30, '#46539a')
      ellipseRows(c, cx - 8, baseY - 30 + bob, 16, 13, '#232a55')
      rect(c, cx - 6, baseY - 26 + bob, 3, 3, '#8fffe0')
      rect(c, cx + 3, baseY - 26 + bob, 3, 3, '#8fffe0')
      for (let i = 0; i < 4; i++) {
        rect(c, cx - 12 + i * 6, baseY - 7 + (i % 2 === 0 ? 0 : 2) + bob, 5, 6, '#46539a')
      }
      rect(c, cx - 12, baseY - 34 + bob, 2, 12, alpha('#9fb4ff', 0.25))
      break
    }
    case 'golem': {
      blob(c, cx - 15, baseY - 32 + bob, 30, 28, '#b07a44')
      blob(c, cx - 24, baseY - 26 + bob, 11, 15, '#96663a')
      blob(c, cx + 13, baseY - 26 + bob, 11, 15, '#96663a')
      rect(c, cx - 9, baseY - 24 + bob, 5, 4, '#ffd166')
      rect(c, cx + 4, baseY - 24 + bob, 5, 4, '#ffd166')
      rect(c, cx - 8, baseY - 14 + bob, 16, 3, '#5e3d1f')
      rect(c, cx - 11, baseY - 30 + bob, 2, 2, P.gold)
      rect(c, cx + 9, baseY - 30 + bob, 2, 2, P.gold)
      rect(c, cx - 2, baseY - 32 + bob, 1, 8, '#8a5a30')
      break
    }
    case 'dragon': {
      const flap = Math.sin(now / 180) > 0 ? -4 : 2
      blob(c, cx - 31, baseY - 36 + flap + bob, 17, 15, '#b1598f')
      blob(c, cx + 14, baseY - 36 + flap + bob, 17, 15, '#b1598f')
      blob(c, cx - 16, baseY - 36 + bob, 32, 32, '#e081b5')
      spike(c, cx - 13, baseY - 34 + bob, 6, 11, P.gold)
      spike(c, cx + 7, baseY - 34 + bob, 6, 11, P.gold)
      rect(c, cx - 9, baseY - 45 + bob, 18, 4, P.gold)
      rect(c, cx - 4, baseY - 48 + bob, 3, 3, P.rose)
      rect(c, cx + 2, baseY - 48 + bob, 3, 3, P.rose)
      rect(c, cx - 9, baseY - 28 + bob, 5, 4, '#fff3b0')
      rect(c, cx + 4, baseY - 28 + bob, 5, 4, '#fff3b0')
      rect(c, cx - 7, baseY - 18 + bob, 14, 4, '#7c2f5a')
      rect(c, cx - 6, baseY - 16 + bob, 2, 3, P.white)
      rect(c, cx + 4, baseY - 16 + bob, 2, 3, P.white)
      break
    }
  }

  if (flash > 0) {
    ellipseRows(c, cx - 16, baseY - 40, 32, 38, alpha(P.white, flash * 0.35))
  }

  const fraction = monster.maxHp > 0 ? monster.hp / monster.maxHp : 0
  const width = 34
  const barX = cx - width / 2
  const barY = baseY - BAR_OFFSET[monster.kind]
  rect(c, barX - 1, barY - 1, width + 2, 6, P.outline)
  rect(c, barX, barY, width, 4, '#3a2b5f')
  rect(c, barX, barY, Math.round(width * fraction), 4, P.rose)
  rect(c, barX, barY, Math.round(width * fraction), 1, alpha(P.white, 0.4))
}

function drawFloaters(c: Ctx, floaters: Floater[], now: number): void {
  for (const floater of floaters) {
    const age = (now - floater.at) / 900
    if (age < 0 || age > 1) continue
    const x = floater.x - tinyWidth(floater.text) / 2
    const y = floater.y - age * 14
    tinyText(c, floater.text, x, y, alpha('#0f0a1e', 1 - age * 0.2))
    tinyText(c, floater.text, x, y - 1, alpha(floater.color, 1 - age))
  }
}

function drawAtmosphere(c: Ctx, state: GameState, now: number): void {
  if (state.mode === 'hypo') {
    rect(c, 0, 0, ARENA_WIDTH, ARENA_HEIGHT, alpha('#3f7fd1', 0.16))
    for (let i = 0; i < 10; i++) {
      const x = (i * 37 + now / 90) % ARENA_WIDTH
      const y = 40 + ((i * 23) % 55)
      rect(c, x, y, 2, 2, alpha('#bfe6ff', 0.4))
    }
  }
  if (state.mode === 'hyper') {
    rect(c, 0, 0, ARENA_WIDTH, ARENA_HEIGHT, alpha('#ff9d4d', 0.08))
  }
  if (state.connection === 'stale') {
    for (let i = 0; i < ARENA_WIDTH; i += 4) {
      rect(c, i, 0, 2, ARENA_HEIGHT, alpha('#0f0a1e', 0.18))
    }
  }
  for (let i = 0; i < 3; i++) {
    rect(c, 0, i, ARENA_WIDTH, 1, alpha('#0f0a1e', 0.4 - i * 0.1))
    rect(c, 0, ARENA_HEIGHT - 1 - i, ARENA_WIDTH, 1, alpha('#0f0a1e', 0.4 - i * 0.1))
  }
}

export function createArenaRenderer(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas 2D is unavailable in this browser.')
  c.imageSmoothingEnabled = false

  return {
    draw(input: RenderInput): void {
      const { state, floaters } = input
      // A still frame for reduced motion: the timestamps that describe what
      // just happened stay live, but the idle loops hold still.
      const now = input.calm ? 0 : input.now
      drawBackdrop(c, now)

      const striking = input.now - input.strikeAt < 190
      const flash = Math.max(0, 1 - (input.now - input.hitAt) / 220)
      const heroX = state.engaged ? HERO_X : HERO_X - 8

      drawMonster(c, MONSTER_X, GROUND, state.monster, now, flash)
      drawHero(c, heroX, GROUND, state.mode, striking, now, state.level)

      if (state.engaged && state.mode === 'hyper') {
        const f = 1 - (input.now % 900) / 900
        tinyText(
          c,
          '!',
          MONSTER_X + 24,
          GROUND - 60 - f * 6,
          alpha('#ffd166', 0.9 - f * 0.4),
        )
      }

      drawAtmosphere(c, state, now)
      drawFloaters(c, floaters, input.now)
    },
  }
}

