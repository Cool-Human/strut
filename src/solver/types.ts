// Units: kN, m, kN·m, kN/m. E in GPa and I in m⁴ on input.
// Signs: x right, y up, rotation anticlockwise positive. Loads are entered
// positive downward; applied moments are entered positive anticlockwise.

/** What the user edits: a straight beam from x = 0 to x = length. */
export interface Beam {
  length: number
  /** GPa */
  E: number
  /** m⁴ */
  I: number
  /** An end with no support is a free end. */
  supports: Support[]
  loads: Load[]
}

export type SupportType = 'pin' | 'roller' | 'fixed'

export interface Support {
  type: SupportType
  x: number
}

export type Load =
  | { type: 'point'; x: number; P: number }
  | { type: 'udl'; start: number; end: number; w: number }
  | { type: 'moment'; x: number; M: number }

// --- Structural model: nodes and members, ready to grow into frames. ---

export interface Restraints {
  ux: boolean
  uy: boolean
  rz: boolean
}

export interface Node {
  x: number
  y: number
  restraints: Restraints
}

export interface Member {
  /** Index of the start node. */
  i: number
  /** Index of the end node. */
  j: number
  length: number
  /** kN·m² */
  EI: number
  /** Positions are measured from the start node. */
  loads: Load[]
}

export interface Model {
  nodes: Node[]
  members: Member[]
}

// --- Results ---

export interface Reaction {
  x: number
  type: SupportType
  /** Upward positive, kN. */
  force: number
  /** Anticlockwise positive, kN·m. Zero unless the support is fixed. */
  moment: number
}

export interface Extreme {
  x: number
  value: number
}

/** A stretch of beam with no jumps: shear is linear and moment quadratic. */
export interface Segment {
  x0: number
  x1: number
  /** Shear, moment, slope and upward deflection just right of x0. */
  V0: number
  M0: number
  slope0: number
  y0: number
  /** Downward distributed load, kN/m. */
  w: number
}

export interface PointValues {
  V: number
  M: number
  /** Upward positive, m. */
  y: number
}

export interface Extremes {
  maxV: Extreme
  minV: Extreme
  maxM: Extreme
  minM: Extreme
  /** The point that moves furthest, up or down. Upward positive, m. */
  deflection: Extreme
}

export interface Solution {
  ok: true
  reactions: Reaction[]
  segments: Segment[]
  extremes: Extremes
  model: Model
  /** Movement of each node, in the order [v0, θ0, v1, θ1, …]. */
  displacements: number[]
  stiffness: StiffnessWorking
}

/** What "Show me how" needs of the equations, in the solution's own order of degrees of freedom. */
export interface StiffnessWorking {
  /** Indices of the unrestrained degrees of freedom. */
  free: number[]
  /** Equivalent nodal loads: the loads on the joints less the fixed-end forces. One per degree of freedom. */
  load: number[]
  /** Stiffness over the free degrees of freedom, or null for a structure too large to show. */
  matrix: number[][] | null
}

export interface Problem {
  ok: false
  kind: 'invalid' | 'unstable'
  message: string
}

export type Result = Solution | Problem
