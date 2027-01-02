import { prepareBeam } from './beam'
import { valuesAt } from './diagrams'
import { solveJob } from './job'
import type { Beam, PointValues, Result, Solution } from './types'

export { explain, nodeName } from './working'
export { barName, isBetween } from './layout'
export { prepareBeam }
export { prepareTruss, solveTruss } from './truss'
export { prepareFrame, solveFrame } from './frame'
export type { Job } from './job'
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
export const solveBeam = (beam: Beam): Result => solveJob(prepareBeam(beam))

/** Shear, moment and deflection just left and just right of x. */
export function valuesOn(solution: Solution, x: number): { left: PointValues; right: PointValues } {
  return valuesAt(solution.segments, solution.model.members[0]!.EI, x)
}
