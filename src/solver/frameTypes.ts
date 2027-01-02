// Units: kN and m. E in GPa, A in m² and I in m⁴ on input.
// Signs: loads are positive to the right, downward and anticlockwise;
// reactions and movements to the right, upward and anticlockwise. Each member
// is read from its left end, or from the bottom if it is vertical.

import type { Segment, Problem, StiffnessWorking } from './types'

/** What the user edits: rigid joints on a plane, joined by straight members. */
export interface Frame {
  joints: FrameJoint[]
  members: FrameBar[]
  groups: MemberGroup[]
  cases: LoadCase[]
  combinations: Combination[]
}

/** A pin leaves the joint free to turn. A roller only stops it moving up or down. */
export type FrameSupport = 'pin' | 'roller' | 'fixed'

export interface FrameJoint {
  /** Unique within the frame, such as A or B2. */
  name: string
  x: number
  y: number
  support: FrameSupport | null
}

export interface FrameBar {
  from: string
  to: string
  /** Name of the group that gives E, A and I. */
  group: string
  /** A released end is a hinge: it carries no moment. */
  releaseFrom: boolean
  releaseTo: boolean
  /** From an opened file, such as M12. Without one, a member goes by its joints. */
  name?: string
}

export interface MemberGroup {
  name: string
  /** GPa */
  E: number
  /** m² */
  A: number
  /** m⁴ */
  I: number
}

export interface LoadCase {
  name: string
  loads: FrameLoad[]
}

export interface Combination {
  name: string
  /** A factor for each case, in the same order as the frame's cases. */
  factors: number[]
}

export type FrameLoad =
  | { type: 'joint'; joint: string; right: number; down: number; moment: number }
  /** `at` is measured along the member from its `from` joint, in m. */
  | { type: 'point'; from: string; to: string; at: number; right: number; down: number }
  /** kN per metre of member, over its whole length. */
  | { type: 'uniform'; from: string; to: string; right: number; down: number }
  /** kN per metre of member, between two distances from its `from` joint, in m. */
  | { type: 'part'; from: string; to: string; start: number; end: number; right: number; down: number }
  /** kN·m, anticlockwise positive. `at` is measured as for a point load. */
  | { type: 'moment'; from: string; to: string; at: number; moment: number }

/** Which loads to solve for: one case, or one combination. */
export type LoadChoice = { kind: 'case' | 'combination'; index: number }

/**
 * A stretch of member with no jumps. `x0`, `x1`, `V0`, `M0`, `slope0`, `y0` and
 * `w` are as for a beam lying along the member, seen from its start.
 */
export interface FrameSegment extends Segment {
  /** Axial force just past x0, tension positive. */
  N0: number
  /** Distributed load along the member, positive towards its end, kN/m. */
  p: number
  /** Movement along the member just past x0, m. */
  u0: number
}

export interface SolvedFrameBar {
  /** The ends as read: left to right, or bottom to top. */
  start: string
  end: string
  /** The member's own name, if it has one. */
  name?: string
  length: number
  /** Unit direction from start to end. */
  cos: number
  sin: number
  /** kN and kN·m² */
  EA: number
  EI: number
  releaseStart: boolean
  releaseEnd: boolean
  segments: FrameSegment[]
}

export interface MemberValues {
  N: number
  V: number
  M: number
  /** Movement along and across the member, m. Across is positive to its left. */
  u: number
  y: number
}

export interface FrameReaction {
  joint: string
  type: FrameSupport
  right: number
  up: number
  /** Anticlockwise positive. Zero unless the support is fixed. */
  moment: number
}

export interface JointMovement {
  right: number
  up: number
  /** Anticlockwise, radians. Null where every member end is released. */
  turn: number | null
}

export interface FrameSolution {
  ok: true
  /** In the same order as the frame's members. */
  members: SolvedFrameBar[]
  reactions: FrameReaction[]
  /** In the same order as the frame's joints. */
  movements: JointMovement[]
  /** The loads solved for, with any factors already applied. */
  loads: FrameLoad[]
  /** Degrees of freedom are [right, up, turn] for each joint in turn. */
  stiffness: StiffnessWorking
}

export type FrameResult = FrameSolution | Problem
