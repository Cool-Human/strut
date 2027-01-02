// The arithmetic of single members, for "Show me how" to explain a step. These
// are for explaining, not solving: the engine solves. tests/terms.test.ts
// checks that the two agree.
import { fixedEndForces } from './fixedEnd'
import type { Bar } from './frame'

/** Euler-Bernoulli stiffness for [vi, θi, vj, θj]. */
export function memberStiffness(EI: number, L: number): number[][] {
  const a = (12 * EI) / L ** 3
  const b = (6 * EI) / L ** 2
  const c = (4 * EI) / L
  const d = (2 * EI) / L
  return [
    [a, b, -a, b],
    [b, c, -b, d],
    [-a, -b, a, -b],
    [b, d, -b, c],
  ]
}

/** Local order [u1, v1, t1, u2, v2, t2]. Closed forms keep released terms exactly zero. */
export function localStiffness({ length: L, EA, EI, releaseStart, releaseEnd }: Bar): number[][] {
  const k = Array.from({ length: 6 }, () => new Array<number>(6).fill(0))
  const set = (indices: number[], values: number[][]) =>
    indices.forEach((row, r) => indices.forEach((col, c) => (k[row]![col] = values[r]![c]!)))
  const axial = EA / L
  set([0, 3], [[axial, -axial], [-axial, axial]])

  let bending: number[][] | null = null
  if (!releaseStart && !releaseEnd) {
    const a = (12 * EI) / L ** 3
    const b = (6 * EI) / L ** 2
    const c = (4 * EI) / L
    const d = (2 * EI) / L
    bending = [[a, b, -a, b], [b, c, -b, d], [-a, -b, a, -b], [b, d, -b, c]]
  } else if (releaseStart !== releaseEnd) {
    const a = (3 * EI) / L ** 3
    const b = (3 * EI) / L ** 2
    const c = (3 * EI) / L
    bending = releaseStart
      ? [[a, 0, -a, b], [0, 0, 0, 0], [-a, 0, a, -b], [b, 0, -b, c]]
      : [[a, b, -a, 0], [b, c, -b, 0], [-a, -b, a, 0], [0, 0, 0, 0]]
  }
  if (bending) set([1, 2, 4, 5], bending)
  return k
}

/** Forces the ends exert on the member to hold them still, in local order. */
export function fixedForces({ length: L, loads, releaseStart, releaseEnd }: Bar): number[] {
  let [Ni, Vi, Mi, Nj, Vj, Mj] = [0, 0, 0, 0, 0, 0]
  // fixedEndForces takes loads positive to the right-hand side, hence the signs.
  const add = (ends: number[]) => {
    Vi += ends[0]!
    Mi += ends[1]!
    Vj += ends[2]!
    Mj += ends[3]!
  }
  for (const { a, along, across } of loads.points) {
    add(fixedEndForces({ type: 'point', P: -across, x: a }, L))
    Ni -= (along * (L - a)) / L
    Nj -= (along * a) / L
  }
  add(fixedEndForces({ type: 'udl', w: -loads.across, start: 0, end: L }, L))
  Ni -= (loads.along * L) / 2
  Nj -= (loads.along * L) / 2
  for (const { a, b, along, across } of loads.parts) {
    add(fixedEndForces({ type: 'udl', w: -across, start: a, end: b }, L))
    // Along the member the load's total acts at its middle.
    const total = along * (b - a)
    const middle = (a + b) / 2
    Ni -= (total * (L - middle)) / L
    Nj -= (total * middle) / L
  }
  for (const { a, moment } of loads.moments) add(fixedEndForces({ type: 'moment', M: moment, x: a }, L))

  // A released end lets go of its moment, which moves load between the ends.
  if (releaseStart && releaseEnd) {
    const shift = (Mi + Mj) / L
    Vi -= shift
    Vj += shift
    Mi = Mj = 0
  } else if (releaseStart) {
    Vi -= (1.5 * Mi) / L
    Vj += (1.5 * Mi) / L
    Mj -= Mi / 2
    Mi = 0
  } else if (releaseEnd) {
    Vi -= (1.5 * Mj) / L
    Vj += (1.5 * Mj) / L
    Mi -= Mj / 2
    Mj = 0
  }
  return [Ni, Vi, Mi, Nj, Vj, Mj]
}

/** Turns [right, up, turn] at both ends into [along, across, turn]. */
export function rotation(cos: number, sin: number): number[][] {
  return [
    [cos, sin, 0, 0, 0, 0],
    [-sin, cos, 0, 0, 0, 0],
    [0, 0, 1, 0, 0, 0],
    [0, 0, 0, cos, sin, 0],
    [0, 0, 0, -sin, cos, 0],
    [0, 0, 0, 0, 0, 1],
  ]
}

export const times = (A: number[][], x: number[]) => A.map((row) => row.reduce((sum, a, c) => sum + a * x[c]!, 0))
