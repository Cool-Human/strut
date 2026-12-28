// Sends work to the solver's thread. All three editors share the one worker.
import type { Reply, Request } from '../solver/worker'

/** Solves packed input somewhere else, in time. */
export type Background = (input: Float64Array<ArrayBuffer>) => Promise<Float64Array>

export class CannotStart extends Error {}

type Settle = { resolve: (output: Float64Array) => void; reject: (error: Error) => void }

const waiting = new Map<number, Settle>()
let worker: Worker | null = null
let dead = false
let sent = 0

function start(): Worker {
  const made = new Worker(new URL('../solver/worker.ts', import.meta.url), { type: 'module' })
  made.onmessage = ({ data }: MessageEvent<Reply>) => {
    const settle = waiting.get(data.id)
    waiting.delete(data.id)
    if ('output' in data) settle?.resolve(data.output)
    else settle?.reject(data.failedToStart ? new CannotStart(data.error) : new Error(data.error))
  }
  // The script itself did not load or run.
  made.onerror = () => {
    dead = true
    for (const { reject } of waiting.values()) reject(new CannotStart())
    waiting.clear()
  }
  return made
}

export const solveInBackground: Background = (input) =>
  new Promise((resolve, reject) => {
    try {
      if (dead) throw new CannotStart()
      worker ??= start()
    } catch {
      reject(new CannotStart())
      return
    }
    const request: Request = { id: ++sent, input }
    waiting.set(request.id, { resolve, reject })
    worker.postMessage(request, [input.buffer])
  })
