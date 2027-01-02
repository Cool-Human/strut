// What a .std file says, as one general 3D model. Nothing here knows about
// beams, trusses or plane frames.
// Units: kN, m, kN·m, kN/m, kN/m². Directions are the file's own: y is up and a
// load is positive along the positive axis, so a downward load is negative.

export type Axis = 'X' | 'Y' | 'Z'
/** Along or about X, Y and Z. */
export type Triple = [number, number, number]

export interface StdModel {
  /** PLANE, SPACE, or another word from the first line. */
  type: string
  title: string
  joints: StdJoint[]
  members: StdMember[]
  supports: StdSupport[]
  cases: StdCase[]
  combinations: StdCombination[]
  /** The file says SET SHEAR, so its own answers leave out shear deformation. */
  leavesOutShear: boolean
}

export interface StdJoint {
  id: number
  at: Triple
}

export interface StdMember {
  id: number
  start: number
  end: number
  /** The line it came from. */
  line: number
  section: StdSection | null
  /** kN/m², or null if the file gives none. */
  E: number | null
  /** kN/m³ */
  density: number | null
  /** Free to move along, then turn about, its own x, y and z at each end. */
  releaseStart: Freedoms
  releaseEnd: Freedoms
  /** The last line that released it, or 0. */
  releaseLine: number
  isTruss: boolean
}

/** Along X, Y, Z, then about X, Y, Z. */
export type Freedoms = [boolean, boolean, boolean, boolean, boolean, boolean]
export const NONE: Freedoms = [false, false, false, false, false, false]

export type StdSection =
  | {
      kind: 'sizes'
      /** m² and m⁴. Iz bends the member in its own x-y plane. Null if not given. */
      A: number | null
      Iy: number | null
      Iz: number | null
      /** Whether STAAD would work out shear deformation in the x-y plane. */
      hasShearArea: boolean
    }
  /** A section from a table, by the words in the file. Its sizes are not in the file. */
  | { kind: 'named'; name: string }

export interface StdSupport {
  joint: number
  line: number
  held: Freedoms
}

export interface StdCase {
  id: number
  title: string
  line: number
  loads: StdLoad[]
}

/** Which way a load on a member acts. A projected load is per metre across, not along. */
export interface Direction {
  axis: Axis
  frame: 'local' | 'global' | 'projected'
}

export type StdLoad =
  /** Weight of the members times `factor`, along a global axis. */
  | { type: 'selfweight'; line: number; axis: Axis; factor: number; members: number[] }
  | { type: 'joint'; line: number; joint: number; force: Triple; moment: Triple }
  /** kN/m, from and to measured from the member's start. Null means the whole member. */
  | { type: 'uniform'; line: number; member: number; direction: Direction; size: number; from: number | null; to: number | null }
  /** kN or kN·m. `at` is from the member's start. Null means the middle. */
  | { type: 'point'; line: number; member: number; direction: Direction; size: number; at: number | null }
  | { type: 'moment'; line: number; member: number; direction: Direction; size: number; at: number | null }

export interface StdCombination {
  id: number
  title: string
  /** Primary cases only. Combinations of combinations are multiplied out. */
  parts: { case: number; factor: number }[]
}
