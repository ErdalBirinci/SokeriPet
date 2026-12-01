import { describe, expect, test } from 'bun:test'
import { createQueue } from '../lib/game/queue'

/** Lets pending microtasks and timers run before the next assertion. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('worker queue', () => {
  test('runs tasks one at a time in arrival order', async () => {
    const enqueue = createQueue()
    const log: string[] = []
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    const first = enqueue(async () => {
      log.push('first:start')
      await gate
      log.push('first:end')
      return 1
    })
    const second = enqueue(async () => {
      log.push('second')
      return 2
    })

    await settle()
    // The second task must wait: the first is still holding the state.
    expect(log).toEqual(['first:start'])

    release()
    expect(await first).toBe(1)
    expect(await second).toBe(2)
    expect(log).toEqual(['first:start', 'first:end', 'second'])
  })

  test('a failed task does not stall the queue', async () => {
    const enqueue = createQueue()
    const failed = enqueue(async () => {
      throw new Error('boom')
    })
    const next = enqueue(async () => 'ok' as const)
    const last = enqueue(async () => 'still running' as const)

    await expect(failed).rejects.toThrow('boom')
    expect(await next).toBe('ok')
    expect(await last).toBe('still running')
  })
})
