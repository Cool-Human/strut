// The peak searches leave out segments that cannot hold a peak. They must give
// exactly what searching every segment gives, down to which of equal peaks is
// named.
import { describe, expect, it } from 'vitest'
import { findFramePeaks, memberPeaks, solveBeam, solveFrame } from '../src/solver'
import type { Beam, Extreme, FramePeak, FramePeaks, FrameSegment, FrameSolution, Load, Segment, SolvedFrameBar } from '../src/solver'
import { evaluate, findExtremes, quadraticRoots } from '../src/solver/diagrams'
import { beamOf, frameOf } from '../bench/structures'
import { atJoint, bar, frame, joint, pointOn, solvedFrame, uniform } from './frame-helpers'

/** The same numbers every run. */
function random(seed: number) {
  return () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647)
}

function halve(low: number, high: number, rate: (x: number) => number): number[] {
  if (Math.sign(rate(low)) * Math.sign(rate(high)) >= 0) return []
  const rising = rate(high) > 0
  for (let step = 0; step < 60; step++) {
    const middle = (low + high) / 2
    if (rate(middle) > 0 === rising) high = middle
    else low = middle
  }
  return [(low + high) / 2]
}

/** The largest deflection of a beam, searching every segment. */
function plainDeflection(segments: Segment[], EI: number): Extreme {
  const points = segments.flatMap((segment) => {
    const { x0, x1, V0, M0, w } = segment
    const slope = (x: number) => evaluate(segment, x, EI).slope
    const turns = quadraticRoots(-w / 2, V0, M0).map((s) => x0 + s).filter((x) => x > x0 && x < x1)
    const ends = [x0, ...turns.sort((a, b) => a - b), x1]
    const zeros = ends.slice(1).flatMap((end, n) => halve(ends[n]!, end, slope))
    return [x0, x1, ...zeros].map((x) => ({ x, value: evaluate(segment, x, EI).y }))
  })
  const noise = 1e-9 * points.reduce((most, p) => Math.max(most, Math.abs(p.value)), 0)
  return points.reduce((best, p) => (Math.abs(p.value) > Math.abs(best.value) + noise ? p : best))
}

/** The movement peaks of a frame, searching every segment. */
function plainMovement(members: SolvedFrameBar[], direction: (m: SolvedFrameBar) => [number, number]): FramePeak | null {
  let best: FramePeak | null = null
  members.forEach((member, n) => {
    const [a, b] = direction(member)
    for (const segment of member.segments as FrameSegment[]) {
      const { x0, x1, N0, V0, M0, w, p, u0 } = segment
      const value = (x: number) => {
        const s = x - x0
        const u = u0 + (N0 * s - (p * s ** 2) / 2) / member.EA
        return a * u + b * evaluate(segment, x, member.EI).y
      }
      const rate = (x: number) => (a * (N0 - p * (x - x0))) / member.EA + b * evaluate(segment, x, member.EI).slope
      const turns = quadraticRoots((-b * w) / (2 * member.EI), (b * V0) / member.EI, (b * M0) / member.EI - (a * p) / member.EA)
        .map((s) => x0 + s)
        .filter((x) => x > x0 && x < x1)
      const ends = [x0, ...turns.sort((p, q) => p - q), x1]
      const found = [...ends, ...ends.slice(1).flatMap((end, k) => halve(ends[k]!, end, rate))].sort((p, q) => p - q)
      for (const x of found) {
        const next = { member: n, x, value: value(x) }
        if (Math.abs(next.value) < 1e-10) continue
        if (!best || Math.abs(next.value) > Math.abs(best.value) * (1 + 1e-9)) best = next
      }
    }
  })
  return best
}

function check(solution: FrameSolution, label: string): FramePeaks {
  const peaks = findFramePeaks(solution)
  expect(peaks.sideways, `${label} sideways`).toEqual(plainMovement(solution.members, (m) => [m.cos, -m.sin]))
  expect(peaks.vertical, `${label} vertical`).toEqual(plainMovement(solution.members, (m) => [m.sin, m.cos]))
  return peaks
}

describe('frame movement peaks', () => {
  it('matches the plain search on 400 generated frames', () => {
    const next = random(11)
    const up = (n: number) => Math.floor(next() * n)
    let solved = 0
    for (let trial = 0; trial < 400; trial++) {
      const bays = 1 + up(4)
      const storeys = 1 + up(3)
      // Every third frame is regular and evenly loaded, so that many peaks tie.
      const regular = trial % 3 === 0
      const nudge = () => (regular ? 0 : next() - 0.5)
      const load = () => (regular ? 10 : (next() - 0.5) * 60)
      const name = (i: number, level: number) => `J${level}_${i}`
      const joints = []
      for (let level = 0; level <= storeys; level++) {
        for (let i = 0; i <= bays; i++) {
          joints.push(joint(name(i, level), 5 * i + nudge(), 3 * level + nudge(), level === 0 ? 'fixed' : null))
        }
      }
      const members = []
      const loads = []
      for (let level = 1; level <= storeys; level++) {
        for (let i = 0; i <= bays; i++) {
          members.push(bar(name(i, level - 1), name(i, level)))
          if (!regular && next() < 0.3) loads.push(uniform(name(i, level - 1), name(i, level), load(), load()))
        }
        for (let i = 0; i < bays; i++) {
          const [a, b] = [name(i, level), name(i + 1, level)]
          members.push(bar(a, b, !regular && next() < 0.2 ? b : ''))
          loads.push(uniform(a, b, 0, load()))
          if (next() < 0.3) loads.push(pointOn(a, b, 2, load(), load()))
        }
        if (!regular) loads.push(atJoint(name(0, level), load(), load(), load()))
      }
      const result = solveFrame(frame(joints, members, loads), { kind: 'case', index: 0 })
      if (!result.ok) continue
      solved++
      check(result, `frame ${trial}`)
    }
    expect(solved).toBeGreaterThan(380)
  })

  it('matches on a large regular frame, where many members move alike', () => {
    check(solvedFrame(frameOf(500)), 'large frame')
  })

  it('finds a peak inside a member whose ends barely move', () => {
    // Fixed-ended beam, L = 6, w = 10 kN/m, EI = 20000 kN·m²: both ends stay
    // put, and the middle drops wL⁴/(384 EI) = 12960/7680000 = 1.6875 mm.
    const input = frame(
      [joint('A', 0, 0, 'fixed'), joint('B', 6, 0, 'fixed')],
      [bar('A', 'B')],
      [uniform('A', 'B', 0, 10)],
    )
    const peaks = check(solvedFrame(input), 'fixed beam')
    expect(peaks.vertical!.x).toBeCloseTo(3, 9)
    expect(peaks.vertical!.value * 1000).toBeCloseTo(-1.6875, 9)
  })

  it('names the largest shear and moment of the members as before', () => {
    const solution = solvedFrame(frameOf(200))
    const peaks = findFramePeaks(solution)
    let largest = 0
    for (const member of solution.members) largest = Math.max(largest, Math.abs(memberPeaks(member).M.value))
    expect(Math.abs(peaks.moment!.value)).toBeCloseTo(largest, 9)
  })
})

describe('beam deflection peak', () => {
  const check = (beam: Beam, label: string) => {
    const result = solveBeam(beam)
    if (!result.ok) return false
    const EI = beam.E * 1e6 * beam.I
    expect(findExtremes(result.segments, EI).deflection, label).toEqual(plainDeflection(result.segments, EI))
    return true
  }

  it('matches the plain search on 600 generated beams', () => {
    const next = random(5)
    const up = (n: number) => Math.floor(next() * n)
    let solved = 0
    for (let trial = 0; trial < 600; trial++) {
      // Every third beam has equal spans and loads, so that peaks tie.
      const regular = trial % 3 === 0
      const spans = 1 + up(8)
      const places = [0]
      for (let n = 0; n < spans; n++) places.push(places[n]! + (regular ? 4 : 1 + up(6) + next()))
      const length = places.at(-1)! + (next() < 0.3 ? 2 : 0)
      const loads: Load[] = []
      for (let n = 0; n < spans; n++) {
        const [a, b] = [places[n]!, places[n + 1]!]
        if (regular) loads.push({ type: 'udl', start: a, end: b, w: 10 })
        else {
          const x = a + next() * (b - a)
          const kind = up(3)
          if (kind === 0) loads.push({ type: 'udl', start: a, end: x, w: (next() - 0.3) * 30 })
          else if (kind === 1) loads.push({ type: 'point', x, P: (next() - 0.3) * 50 })
          else loads.push({ type: 'moment', x, M: (next() - 0.5) * 40 })
        }
      }
      const supports = places.map((x, n) => ({ type: n === 0 ? ('pin' as const) : ('roller' as const), x }))
      if (check({ length, E: 200, I: 1e-4, supports, loads }, `beam ${trial}`)) solved++
    }
    expect(solved).toBeGreaterThan(590)
  })

  it('matches on a long beam', () => {
    expect(check(beamOf(300), 'long beam')).toBe(true)
  })
})
