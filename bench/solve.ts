// Times one solve in a process of its own, so a run that takes too long or too
// much memory can be stopped: node --import ./bench/ts.mjs bench/solve.ts frame 500
import { readFileSync } from 'node:fs'
import { solveBeam, solveFrame, solveTruss } from '../src/solver'
import { startEngine } from '../src/solver/engine'
import { beamOf, frameOf, trussOf } from './structures'

startEngine(new WebAssembly.Module(readFileSync(new URL('../src/solver/engine.wasm', import.meta.url))))

const [kind, size] = [process.argv[2], Number(process.argv[3])]
const run = {
  beam: () => {
    const beam = beamOf(size)
    return { members: size, unknowns: size + 1, solve: () => solveBeam(beam) }
  },
  truss: () => {
    const truss = trussOf(size)
    const held = truss.joints.filter((joint) => joint.support).length
    return { members: truss.members.length, unknowns: 2 * (truss.joints.length - held), solve: () => solveTruss(truss) }
  },
  frame: () => {
    const frame = frameOf(size)
    const held = frame.joints.filter((joint) => joint.support).length
    return {
      members: frame.members.length,
      unknowns: 3 * (frame.joints.length - held),
      solve: () => solveFrame(frame, { kind: 'case', index: 0 }),
    }
  },
}[kind as 'beam' | 'truss' | 'frame']()

const times: number[] = []
const began = performance.now()
// The first runs warm the engine up. Long ones are timed once.
while (times.length < 15 && (times.length === 0 || performance.now() - began < 3000)) {
  const start = performance.now()
  const result = run.solve()
  times.push(performance.now() - start)
  if (!result.ok) throw new Error(result.message)
}
const settled = times.slice(Math.floor(times.length / 3)).sort((a, b) => a - b)
console.log(
  JSON.stringify({
    kind,
    members: run.members,
    unknowns: run.unknowns,
    runs: times.length,
    ms: settled[Math.floor(settled.length / 2)],
  }),
)
