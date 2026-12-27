// The app's worker starts the engine. Tests start it here, from the built file.
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/solver/engine'

startEngine(new WebAssembly.Module(readFileSync(new URL('../src/solver/engine.wasm', import.meta.url))))
