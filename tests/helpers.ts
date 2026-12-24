import { expect } from 'vitest'
import { solveBeam, valuesOn } from '../src/solver'
import type { Beam, Load, Solution, Support } from '../src/solver'

/** EI = 200 GPa × 1e-4 m⁴ = 20000 kN·m² unless I is given. */
export function beam(length: number, supports: Support[], loads: Load[], I = 1e-4): Beam {
  return { length, E: 200, I, supports, loads }
}

export const pin = (x: number): Support => ({ type: 'pin', x })
export const roller = (x: number): Support => ({ type: 'roller', x })
export const fixed = (x: number): Support => ({ type: 'fixed', x })
export const point = (x: number, P: number): Load => ({ type: 'point', x, P })
export const udl = (start: number, end: number, w: number): Load => ({ type: 'udl', start, end, w })
export const moment = (x: number, M: number): Load => ({ type: 'moment', x, M })

export function solved(input: Beam): Solution {
  const result = solveBeam(input)
  if (!result.ok) throw new Error(result.message)
  return result
}

export const near = (actual: number, expected: number) => expect(actual).toBeCloseTo(expected, 6)

export function expectForces(solution: Solution, forces: number[]) {
  expect(solution.reactions).toHaveLength(forces.length)
  forces.forEach((force, n) => near(solution.reactions[n]!.force, force))
}

export const momentAt = (solution: Solution, x: number) => {
  const { left, right } = valuesOn(solution, x)
  return { left: left.M, right: right.M }
}

export const shearAt = (solution: Solution, x: number) => {
  const { left, right } = valuesOn(solution, x)
  return { left: left.V, right: right.V }
}
