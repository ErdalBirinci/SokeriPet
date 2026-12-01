/**
 * Runs async tasks one at a time, in the order they were queued.
 *
 * The worker hears about a new CGM reading and about an alarm tick through
 * different Chrome events, and both write the same game state. Without a
 * queue the two can read the same state, and whichever writes last wins: a
 * settle can be rewound, or the same minute can be credited twice.
 */
export function createQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve()

  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = tail.then(task, task)
    tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }
}
