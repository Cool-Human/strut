// The member terms used to explain a step are the ones the engine solves with.
import { describe, expect, it } from 'vitest'
import { applyLoads, readBar } from '../src/solver/frame'
import { fixedForces, localStiffness, rotation } from '../src/solver/terms'
import { bar, frame, joint, near, pointOn, solvedFrame, uniform } from './frame-helpers'

// AB is 5 m long from (0, 0) to (3, 4). BC is 5 m level, hinged at C. Only B moves.
const input = frame(
  [joint('A', 0, 0, 'fixed'), joint('B', 3, 4), joint('C', 8, 4, 'fixed')],
  [bar('A', 'B'), bar('B', 'C', 'C')],
  [pointOn('A', 'B', 2.5, 0, 10), uniform('B', 'C', 0, 12)],
)

describe('the engine and the explanation', () => {
  const { matrix, load, free } = solvedFrame(input).stiffness

  it('gives the hand-calculated equations at B', () => {
    expect(free).toEqual([3, 4, 5])
    // EA/L = 200e6 × 1 / 5 = 4e7. 12EI/L³ = 12 × 20000 / 125 = 1920.
    // uu = AB: 4e7 × 0.6² + 1920 × 0.8². BC: 4e7.
    near(matrix![0]![0], 4e7 * 0.36 + 1920 * 0.64 + 4e7)
    // θθ = AB: 4EI/L = 16000. BC, hinged at C: 3EI/L = 12000.
    near(matrix![2]![2], 28000)
    // AB, mid-span load of 10 down: 6 across and 8 along. Clamped at B: 4 along
    // and 3 across, so 0 right and 5 up, and PL/8 = 6 × 5/8 = 3.75 clockwise.
    // BC propped: 5wL/8 = 37.5 up and wL²/8 = 37.5 anticlockwise at B.
    // The load on a movement is minus what the clamps give.
    near(load[3], 0)
    near(load[4], -5 - 37.5)
    near(load[5], 3.75 - 37.5)
  })

  it('agrees with the terms worked out member by member', () => {
    const indexOf = new Map(input.joints.map((j, n) => [j.name, n]))
    const bars = input.members.map((member) => readBar(member, input.joints, indexOf, input.groups))
    applyLoads(input.cases[0]!.loads, bars, indexOf)
    const K = Array.from({ length: 9 }, () => new Array<number>(9).fill(0))
    const F = new Array<number>(9).fill(0)
    for (const one of bars) {
      const k = localStiffness(one)
      const fixed = fixedForces(one)
      const T = rotation(one.cos, one.sin)
      one.dofs.forEach((row, r) => {
        one.dofs.forEach((col, c) => {
          for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) K[row]![col]! += T[a]![r]! * k[a]![b]! * T[b]![c]!
        })
        for (let a = 0; a < 6; a++) F[row]! -= T[a]![r]! * fixed[a]!
      })
    }
    free.forEach((row, r) => free.forEach((col, c) => expect(matrix![r]![c]).toBeCloseTo(K[row]![col]!, 6)))
    F.forEach((value, dof) => near(load[dof], value))
  })
})
