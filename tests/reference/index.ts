import { findInvalid, findUnstable, toModel } from './beam'
import { buildSegments, findExtremes, valuesAt } from './diagrams'
import { solveModel } from './stiffness'
import type { Beam, PointValues, Reaction, Result, Solution } from './types'

export { explain, nodeName } from './working'
export { isBetween } from './layout'
export { solveTruss } from './truss'
export { solveFrame } from './frame'
export { findFramePeaks, frameValuesAt, memberPeaks } from './frameMembers'
export type { FramePeak, FramePeaks } from './frameMembers'
export type * from './types'
export type * from './trussTypes'
export type * from './frameTypes'
export { explainTruss } from './trussWorking'
export type { TrussWorking } from './trussWorking'
export { explainFrame } from './frameWorking'
export type { Working } from './working'
export type { WorkingBlock, WorkingStep } from './writing'

/** Solves a beam, or says in plain words why it cannot be solved. */
export function solveBeam(beam: Beam): Result {
  const problem = findInvalid(beam) ?? findUnstable(beam)
  if (problem) return problem

  const model = toModel(beam)
  const stiffness = solveModel(model)
  if (!stiffness) {
    return { ok: false, kind: 'unstable', message: 'Unstable: the supports cannot hold this beam still.' }
  }

  const reactions = [...beam.supports]
    .sort((a, b) => a.x - b.x)
    .map((support): Reaction => {
      const node = nearestNode(model.nodes, support.x)
      return {
        // The node's own position, so diagrams break exactly where nodes are.
        x: model.nodes[node]!.x,
        type: support.type,
        force: stiffness.reactions[2 * node]!,
        moment: stiffness.reactions[2 * node + 1]!,
      }
    })
  const segments = buildSegments(beam, reactions, model, stiffness.displacements)
  const extremes = findExtremes(segments, model.members[0]!.EI)
  return { ok: true, reactions, segments, extremes, model, stiffness }
}

/** Shear, moment and deflection just left and just right of x. */
export function valuesOn(solution: Solution, x: number): { left: PointValues; right: PointValues } {
  return valuesAt(solution.segments, solution.model.members[0]!.EI, x)
}

function nearestNode(nodes: { x: number }[], x: number): number {
  return nodes.reduce(
    (best, node, n) => (Math.abs(node.x - x) < Math.abs(nodes[best]!.x - x) ? n : best),
    0,
  )
}
