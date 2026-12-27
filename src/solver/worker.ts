/// <reference types="vite/client" />
// Runs the engine off the UI thread. Takes { id, input } and answers
// { id, output } or { id, error }. The buffers are handed over, not copied.
import { runEngine, startEngine } from './engine'
import url from './engine.wasm?url'

export interface Request {
  id: number
  input: Float64Array<ArrayBuffer>
}

export type Reply =
  | { id: number; output: Float64Array<ArrayBuffer> }
  /** `failedToStart` marks an engine that never loaded. */
  | { id: number; error: string; failedToStart: boolean }

const started = fetch(url).then(async (response) => {
  startEngine(await WebAssembly.compile(await response.arrayBuffer()))
})

const reply = (message: Reply, transfer: Transferable[] = []) => postMessage(message, { transfer })

onmessage = async ({ data: { id, input } }: MessageEvent<Request>) => {
  try {
    await started
  } catch (error) {
    reply({ id, error: String(error), failedToStart: true })
    return
  }
  try {
    const output = runEngine(input)
    reply({ id, output }, [output.buffer])
  } catch (error) {
    reply({ id, error: String(error), failedToStart: false })
  }
}
