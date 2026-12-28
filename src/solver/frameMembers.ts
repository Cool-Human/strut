// Values along frame members, from the equilibrium of their solved end forces.

import { evaluate, findForceExtremes, movementBound, OUT_OF_REACH, quadraticRoots, segmentsAt } from './diagrams'
import type { FrameSegment, FrameSolution, MemberValues, SolvedFrameBar } from './frameTypes'
import type { Extreme } from './types'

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
  const { maxV, minV, maxM, minM } = findForceExtremes(member.segments, member.EI)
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

  // Movement: the ends and middle of every segment first, to have something to beat.
  const reached = { sideways: 0, vertical: 0 }
  for (const bar of members) {
    for (const segment of bar.segments) {
      const { x0, x1 } = segment
      for (const x of [x0, (x0 + x1) / 2, x1]) {
        const { u, y } = movedAt(bar, segment, x)
        reached.sideways = Math.max(reached.sideways, Math.abs(bar.cos * u - bar.sin * y))
        reached.vertical = Math.max(reached.vertical, Math.abs(bar.sin * u + bar.cos * y))
      }
    }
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
    for (const point of movementPeaks(bar, bar.cos, -bar.sin, reached.sideways)) offer('sideways', n, point, 1e-10)
    for (const point of movementPeaks(bar, bar.sin, bar.cos, reached.vertical)) offer('vertical', n, point, 1e-10)
  })
  return peaks
}

/** The movement along and across a member at x, within one of its segments. */
function movedAt(member: SolvedFrameBar, segment: FrameSegment, x: number): { u: number; y: number } {
  const { x0, N0, p, u0 } = segment
  const s = x - x0
  return { u: u0 + (N0 * s - (p * s ** 2) / 2) / member.EA, y: evaluate(segment, x, member.EI).y }
}

/**
 * Where the movement in one global direction, a·u + b·y, may be largest: the
 * ends, and every point where it stops growing. A segment that cannot come near
 * `reached`, a size the frame is known to move, gives only its ends.
 */
function movementPeaks(member: SolvedFrameBar, a: number, b: number, reached: number): Extreme[] {
  return member.segments.flatMap((segment) => {
    const { x0, x1, N0, V0, M0, w, p, u0 } = segment
    const value = (x: number) => {
      const { u, y } = movedAt(member, segment, x)
      return { x, value: a * u + b * y }
    }
    const sides = [value(x0), value(x1)]
    const endValue = Math.max(Math.abs(sides[0]!.value), Math.abs(sides[1]!.value))
    const L = x1 - x0
    const along = (Math.abs(u0) + (Math.abs(N0) * L + Math.abs(p) * L ** 2) / member.EA) * Math.abs(a)
    const bound = movementBound(segment, member.EI, endValue, b, Math.abs(a * p) / member.EA, along)
    if (bound < reached * OUT_OF_REACH) return sides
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
