// Values along frame members, from the equilibrium of their solved end forces.

import { evaluate, findExtremes, quadraticRoots, segmentsAt } from './diagrams'
import type { FrameSegment, FrameSolution, MemberValues, SolvedFrameBar } from './frameTypes'
import type { Extreme } from './types'

/** The loads on one member, resolved along it and to its left. */
export interface MemberLoads {
  /** `a` is measured from the member's start. */
  points: { a: number; along: number; across: number }[]
  /** Uniform loads, kN/m. */
  along: number
  across: number
}

/**
 * `ends` are the forces on the member at its ends and `moved` their movements,
 * both in local order [u1, v1, t1, u2, v2, t2].
 */
export function buildFrameSegments(
  { length, EA, EI }: { length: number; EA: number; EI: number },
  loads: MemberLoads,
  ends: number[],
  moved: number[],
): FrameSegment[] {
  const xs = [...new Set([0, length, ...loads.points.map((point) => point.a)])].sort((a, b) => a - b)
  const p = loads.along
  // Segment takes the uniform load positive towards the right-hand side.
  const w = -loads.across

  const chain = (slopeStart: number) => {
    let N = -ends[0]!
    let V = ends[1]!
    const M = -ends[2]!
    let at = { M, slope: slopeStart, y: moved[1]!, u: moved[0]! }
    let end = at
    const segments = xs.slice(0, -1).map((x0, n): FrameSegment => {
      const x1 = xs[n + 1]!
      for (const point of loads.points) {
        if (point.a !== x0) continue
        N -= point.along
        V += point.across
      }
      const segment = { x0, x1, V0: V, M0: at.M, slope0: at.slope, y0: at.y, w, N0: N, p, u0: at.u }
      const s = x1 - x0
      const next = evaluate(segment, x1, EI)
      end = { M: next.M, slope: next.slope, y: next.y, u: at.u + (N * s - (p * s ** 2) / 2) / EA }
      at = end
      V = next.V
      N -= p * s
      return segment
    })
    return { segments, endY: end.y }
  }

  // The start slope comes from where the ends are, not from how the joint
  // turns, so it is right when the start is released.
  const trial = chain(0)
  return chain((moved[4]! - trial.endY) / length).segments
}

/** Axial force, shear, moment and movement just left and just right of x. */
export function frameValuesAt(member: SolvedFrameBar, x: number): { left: MemberValues; right: MemberValues } {
  const pick = (segment: FrameSegment): MemberValues => {
    const s = x - segment.x0
    const { V, M, y } = evaluate(segment, x, member.EI)
    return {
      N: segment.N0 - segment.p * s,
      V,
      M,
      u: segment.u0 + (segment.N0 * s - (segment.p * s ** 2) / 2) / member.EA,
      y,
    }
  }
  const { before, after } = segmentsAt(member.segments, x)
  const left = before && pick(before)
  const right = after && pick(after)
  if (!left && !right) throw new RangeError(`x = ${x} is not on the member`)
  // Outside the member there is no force or moment.
  const outside = ({ u, y }: MemberValues): MemberValues => ({ N: 0, V: 0, M: 0, u, y })
  return { left: left ?? outside(right!), right: right ?? outside(left!) }
}

/** The largest in size, keeping the earlier one when two differ only by rounding. */
function larger<T extends { value: number }>(best: T | null, next: T): T {
  return !best || Math.abs(next.value) > Math.abs(best.value) * (1 + 1e-9) ? next : best
}

/** The axial force, shear and moment largest in size on a member, signed. */
export function memberPeaks(member: SolvedFrameBar): { N: Extreme; V: Extreme; M: Extreme } {
  const { maxV, minV, maxM, minM } = findExtremes(member.segments, member.EI)
  const either = (a: Extreme, b: Extreme) => [a, b].sort((p, q) => p.x - q.x).reduce<Extreme | null>(larger, null)!
  const axial = member.segments.flatMap(({ x0, x1, N0, p }) => [
    { x: x0, value: N0 },
    { x: x1, value: N0 - p * (x1 - x0) },
  ])
  return { N: axial.reduce<Extreme | null>(larger, null)!, V: either(maxV, minV), M: either(maxM, minM) }
}

export interface FramePeak {
  /** Index of the member. */
  member: number
  x: number
  value: number
}

export interface FramePeaks {
  tension: FramePeak | null
  compression: FramePeak | null
  shear: FramePeak | null
  moment: FramePeak | null
  /** Largest movement to the right or left, and up or down, m. */
  sideways: FramePeak | null
  vertical: FramePeak | null
}

const found = new WeakMap<FrameSolution, FramePeaks>()

/** The largest values anywhere in the frame. Null where there is none. */
export function findFramePeaks(solution: FrameSolution): FramePeaks {
  // Asked for on every pointer move, so kept with its solution.
  let peaks = found.get(solution)
  if (!peaks) found.set(solution, (peaks = searchPeaks(solution)))
  return peaks
}

function searchPeaks({ members }: FrameSolution): FramePeaks {
  const peaks: FramePeaks = {
    tension: null,
    compression: null,
    shear: null,
    moment: null,
    sideways: null,
    vertical: null,
  }
  const offer = (key: keyof FramePeaks, member: number, { x, value }: Extreme, floor: number) => {
    if (Math.abs(value) >= floor) peaks[key] = larger(peaks[key], { member, x, value })
  }

  members.forEach((bar, n) => {
    const { V, M } = memberPeaks(bar)
    offer('shear', n, V, 5e-7)
    offer('moment', n, M, 5e-7)
    for (const { x0, x1, N0, p } of bar.segments) {
      for (const point of [{ x: x0, value: N0 }, { x: x1, value: N0 - p * (x1 - x0) }]) {
        offer(point.value > 0 ? 'tension' : 'compression', n, point, 5e-7)
      }
    }
    for (const point of movementPeaks(bar, bar.cos, -bar.sin)) offer('sideways', n, point, 1e-10)
    for (const point of movementPeaks(bar, bar.sin, bar.cos)) offer('vertical', n, point, 1e-10)
  })
  return peaks
}

/**
 * Where the movement in one global direction, a·u + b·y, may be largest: the
 * ends, and every point where it stops growing.
 */
function movementPeaks(member: SolvedFrameBar, a: number, b: number): Extreme[] {
  return member.segments.flatMap((segment) => {
    const { x0, x1, N0, V0, M0, w, p, u0 } = segment
    const value = (x: number) => {
      const s = x - x0
      const u = u0 + (N0 * s - (p * s ** 2) / 2) / member.EA
      return { x, value: a * u + b * evaluate(segment, x, member.EI).y }
    }
    const rate = (x: number) =>
      (a * (N0 - p * (x - x0))) / member.EA + b * evaluate(segment, x, member.EI).slope

    // The rate is a cubic. Between the turning points of the rate, where its
    // own quadratic rate is zero, it can pass through zero only once.
    const turns = quadraticRoots((-b * w) / (2 * member.EI), (b * V0) / member.EI, (b * M0) / member.EI - (a * p) / member.EA)
      .map((s) => x0 + s)
      .filter((x) => x > x0 && x < x1)
    const ends = [x0, ...turns.sort((p, q) => p - q), x1]

    const points = ends.map(value)
    for (let n = 1; n < ends.length; n++) {
      let low = ends[n - 1]!
      let high = ends[n]!
      if (Math.sign(rate(low)) * Math.sign(rate(high)) >= 0) continue
      const rising = rate(high) > 0
      for (let step = 0; step < 60; step++) {
        const middle = (low + high) / 2
        if (rate(middle) > 0 === rising) high = middle
        else low = middle
      }
      points.push(value((low + high) / 2))
    }
    return points.sort((p, q) => p.x - q.x)
  })
}
