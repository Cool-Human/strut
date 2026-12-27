import { expect } from 'vitest'
import { frameValuesAt, solveFrame } from '../src/solver'
import type { Frame, FrameBar, FrameJoint, FrameLoad, FrameSolution, FrameSupport, MemberValues } from '../src/solver'

export const joint = (name: string, x: number, y: number, support: FrameSupport | null = null): FrameJoint => ({
  name,
  x,
  y,
  support,
})

/** `hinges` lists the ends that are released, by joint name. */
export const bar = (from: string, to: string, hinges = '', group = 'Main'): FrameBar => ({
  from,
  to,
  group,
  releaseFrom: hinges.includes(from),
  releaseTo: hinges.includes(to),
})

export const atJoint = (name: string, right: number, down: number, moment = 0): FrameLoad => ({
  type: 'joint',
  joint: name,
  right,
  down,
  moment,
})
export const uniform = (from: string, to: string, right: number, down: number): FrameLoad => ({
  type: 'uniform',
  from,
  to,
  right,
  down,
})
export const pointOn = (from: string, to: string, at: number, right: number, down: number): FrameLoad => ({
  type: 'point',
  from,
  to,
  at,
  right,
  down,
})

/** One case. E = 200 GPa, A = 1 m², I = 1e-4 m⁴ unless given. */
export function frame(joints: FrameJoint[], members: FrameBar[], loads: FrameLoad[], section = {}): Frame {
  return {
    joints,
    members,
    groups: [{ name: 'Main', E: 200, A: 1, I: 1e-4, ...section }],
    cases: [{ name: 'Case 1', loads }],
    combinations: [],
  }
}

export function solvedFrame(input: Frame, index = 0, kind: 'case' | 'combination' = 'case'): FrameSolution {
  const result = solveFrame(input, { kind, index })
  if (!result.ok) throw new Error(result.message)
  return result
}

/** Within 0.1%, the tolerance in SPEC-FRAMES.md. */
export const within = (actual: number | null | undefined, expected: number) =>
  expect(Math.abs((actual ?? NaN) - expected), `${actual} should be ${expected}`).toBeLessThanOrEqual(
    Math.max(Math.abs(expected) * 1e-3, 1e-6),
  )
export const near = (actual: number | null | undefined, expected: number) => expect(actual).toBeCloseTo(expected, 6)

const barOf = (solution: FrameSolution, a: string, b: string) => {
  const found = solution.members.find((m) => (m.start === a && m.end === b) || (m.start === b && m.end === a))
  if (!found) throw new Error(`no member ${a}${b}`)
  return found
}

/** Values in member ab, at a distance from a, on the side nearer to b. */
export function valuesIn(solution: FrameSolution, a: string, b: string, distance: number): MemberValues {
  const member = barOf(solution, a, b)
  const { left, right } = frameValuesAt(member, member.start === a ? distance : member.length - distance)
  return member.start === a ? right : left
}

/** Values in member ab, right at its end a. */
export const valuesAtEnd = (solution: FrameSolution, a: string, b: string) => valuesIn(solution, a, b, 0)

export function reactionAt(solution: FrameSolution, name: string) {
  const reaction = solution.reactions.find((r) => r.joint === name)
  if (!reaction) throw new Error(`no support at ${name}`)
  return reaction
}

export function movementOf(input: Frame, solution: FrameSolution, name: string) {
  return solution.movements[input.joints.findIndex((j) => j.name === name)]!
}
