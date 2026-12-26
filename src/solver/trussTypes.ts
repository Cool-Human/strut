// Units: kN and m. E in GPa and A in mm² on input.
// Signs: loads are positive to the right and downward; reactions and movements
// are positive to the right and upward; member tension is positive.

import type { Problem } from './types'

/** What the user edits: joints on a plane, joined by straight members. */
export interface Truss {
  /** GPa, the same for every member. */
  E: number
  /** mm², the same for every member. */
  A: number
  joints: Joint[]
  members: Bar[]
}

/** A pin holds a joint both ways. A roller only stops it moving up or down. */
export type JointSupport = 'pin' | 'roller'

export interface Joint {
  /** Unique within the truss, such as A or B2. */
  name: string
  x: number
  y: number
  support: JointSupport | null
  /** Load, kN. */
  right: number
  down: number
}

/** A member, by the names of the joints at its ends. */
export interface Bar {
  from: string
  to: string
}

export interface SolvedBar extends Bar {
  length: number
  /** Unit direction from one end to the other. */
  cos: number
  sin: number
  /** kN, tension positive. */
  force: number
}

export interface JointReaction {
  joint: string
  type: JointSupport
  /** kN. Always zero for a roller. */
  right: number
  up: number
}

export interface TrussStiffness {
  /** Degrees of freedom are [right, up] for each joint in turn. */
  K: number[][]
  F: number[]
  /** Indices of the unrestrained degrees of freedom. */
  free: number[]
}

export interface TrussSolution {
  ok: true
  /** In the same order as the truss's members. */
  members: SolvedBar[]
  reactions: JointReaction[]
  /** Movement of each joint in m, in the same order as the truss's joints. */
  displacements: { right: number; up: number }[]
  /** Whether equilibrium alone is enough to find every force. */
  isDeterminate: boolean
  /** kN */
  EA: number
  stiffness: TrussStiffness
}

export type TrussResult = TrussSolution | Problem
