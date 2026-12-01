import { describe, expect, test } from 'bun:test'
import { createInitialState, monsterFor } from '../lib/game/engine'
import { createArenaRenderer } from '../lib/game/render'
import type { GameState, HeroMode, MonsterKind } from '../lib/game/types'

type Rect = [number, number, number, number]

function stubCanvas() {
  const calls: Rect[] = []
  const ctx = {
    fillStyle: '',
    imageSmoothingEnabled: true,
    fillRect(x: number, y: number, w: number, h: number) {
      for (const value of [x, y, w, h]) {
        if (!Number.isFinite(value)) throw new Error(`non-finite rect ${value}`)
      }
      calls.push([x, y, w, h])
    },
  }
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  return { canvas, calls }
}

function stateWith(patch: Partial<GameState>): GameState {
  return { ...createInitialState(0), updatedAt: 0, ...patch }
}

describe('arena renderer', () => {
  test('draws every hero mode without producing invalid geometry', () => {
    const modes: HeroMode[] = ['focus', 'hyper', 'hypo']
    for (const mode of modes) {
      const { canvas, calls } = stubCanvas()
      const renderer = createArenaRenderer(canvas)
      renderer.draw({
        state: stateWith({ mode }),
        now: 1234,
        floaters: [{ text: '23', x: 156, y: 58, at: 1000, color: '#fff' }],
        strikeAt: 1234,
        hitAt: 1200,
      })
      expect(calls.length).toBeGreaterThan(400)
    }
  })

  test('draws every monster kind', () => {
    const kinds: MonsterKind[] = ['slime', 'bat', 'wraith', 'golem', 'dragon']
    for (const kind of kinds) {
      const { canvas, calls } = stubCanvas()
      const renderer = createArenaRenderer(canvas)
      renderer.draw({
        state: stateWith({
          monster: { ...monsterFor(1), kind },
          connection: 'stale',
        }),
        now: 500,
        floaters: [],
        strikeAt: 0,
        hitAt: 0,
      })
      expect(calls.length).toBeGreaterThan(300)
    }
  })

  test('survives missing readings and animation time zero', () => {
    const { canvas } = stubCanvas()
    const renderer = createArenaRenderer(canvas)
    expect(() =>
      renderer.draw({
        state: stateWith({ reading: null, mode: 'focus' }),
        now: 0,
        floaters: [],
        strikeAt: 0,
        hitAt: 0,
      }),
    ).not.toThrow()
  })
})
