// The engine against the TypeScript solver it replaced (tests/reference), on
// generated structures. Every number must agree to 1e-9 of the largest of its
// kind on that structure. Where that largest is itself only rounding noise
// (below ZERO, in kN, kN·m, m or radians) there is nothing to be relative to,
// and both must be that small.
import { describe, expect, it } from 'vitest'
import { explain, explainFrame, explainTruss, findFramePeaks, memberPeaks, solveBeam, solveFrame, solveTruss } from '../src/solver'
import type { Beam, Frame, FrameLoad, FrameSupport, Joint, LoadChoice, Load, Support, SupportType, Truss } from '../src/solver'
import * as old from './reference'
import { polynomials } from './reference/working'
import { format } from './reference/format'
import { sum } from './reference/writing'
import { localStiffness, readBar, rotation } from './reference/frame'
import { direction } from './reference/layout'

/** The old solver came before loads on part of a member, which these frames do not have. */
const asOld = (frame: Frame) => frame as Parameters<typeof old.solveFrame>[0]

type Random = () => number

/** The same numbers every run. */
function random(seed: number): Random {
  return () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647)
}
const whole = (next: Random, from: number, to: number) => from + Math.floor(next() * (to - from + 1))
const pick = <T>(next: Random, items: readonly T[]) => items[whole(next, 0, items.length - 1)]!
const round = (value: number, places = 2) => Number(value.toFixed(places))
const size = (next: Random) => round((next() - 0.3) * 40) || 7
/** Mostly small, some up to 200. */
const membersWanted = (next: Random) => (next() < 0.9 ? whole(next, 1, 25) : whole(next, 26, 200))

// --- Generators ---

function beamOf(next: Random, spans: number): Beam {
  const lengths = Array.from({ length: spans }, () => (next() < 0.7 ? whole(next, 1, 8) : round(1 + next() * 7, 3)))
  const xs = lengths.reduce((all, l) => [...all, round(all.at(-1)! + l, 3)], [0])
  const length = xs.at(-1)!
  const supports: Support[] = []
  const shape = next()
  if (shape < 0.1) supports.push({ type: 'fixed', x: next() < 0.5 ? 0 : length })
  else {
    for (const x of xs) {
      // Overhangs: an end is sometimes left free.
      if ((x === 0 || x === length) && spans > 1 && next() < 0.2) continue
      supports.push({ type: pick(next, ['roller', 'roller', 'pin', 'fixed'] as SupportType[]), x })
    }
    if (next() < 0.93 && supports.length > 0 && supports.every((s) => s.type === 'roller')) supports[0]!.type = 'pin'
  }
  if (next() < 0.02) supports.push({ type: 'roller', x: length * 2 })
  const anywhere = () => (next() < 0.3 ? pick(next, xs) : round(next() * length, next() < 0.5 ? 1 : 3))
  const loads = Array.from({ length: whole(next, 0, Math.min(spans + 4, 60)) }, (): Load => {
    const kind = pick(next, ['point', 'udl', 'moment'] as const)
    if (kind === 'point') return { type: 'point', x: anywhere(), P: size(next) }
    if (kind === 'moment') return { type: 'moment', x: anywhere(), M: size(next) }
    const [a, b] = [anywhere(), anywhere()].sort((p, q) => p - q) as [number, number]
    return { type: 'udl', start: a, end: b === a ? (next() < 0.9 ? Math.max(length, a) : a) : b, w: size(next) }
  })
  return { length, E: pick(next, [200, 30, 70]), I: pick(next, [1e-4, 5e-5, 8.33e-3]), supports, loads }
}

/** Joints on a jittered grid, with the members that would keep it stiff. */
function grid(next: Random, members: number, perPanel: number) {
  const bays = Math.max(1, Math.round(Math.sqrt(members / perPanel) * (0.5 + next())))
  const storeys = Math.max(1, Math.round(members / (perPanel * bays)))
  const jitter = next() < 0.6 ? 0.6 : 0
  const places = Array.from({ length: (bays + 1) * (storeys + 1) }, (_, n) => {
    const [i, level] = [n % (bays + 1), Math.floor(n / (bays + 1))]
    return {
      name: `J${n}`,
      x: round(i * 4 + (next() - 0.5) * jitter),
      y: round(level * 3 + (level ? (next() - 0.5) * jitter : 0)),
      level,
      i,
    }
  })
  return { bays, storeys, places, at: (i: number, level: number) => level * (bays + 1) + i }
}

function trussOf(next: Random, members: number): Truss {
  const { bays, storeys, places, at } = grid(next, members, 3)
  const bars: [number, number][] = []
  for (let level = 1; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) bars.push([at(i, level - 1), at(i, level)])
    for (let i = 0; i < bays; i++) {
      bars.push([at(i, level), at(i + 1, level)])
      bars.push(next() < 0.5 ? [at(i, level - 1), at(i + 1, level)] : [at(i + 1, level - 1), at(i, level)])
    }
  }
  if (next() < 0.5) for (let i = 0; i < bays; i++) bars.push([at(i, 0), at(i + 1, 0)])
  // A missing member or two often leaves a mechanism.
  while (next() < 0.2 && bars.length > 1) bars.splice(whole(next, 0, bars.length - 1), 1)
  const joints = places.map(({ name, x, y, level }): Joint => {
    const support = level === 0 ? (next() < 0.7 ? 'pin' : next() < 0.7 ? 'roller' : null) : null
    const loaded = next() < 0.5
    return { name, x, y, support, right: loaded ? size(next) : 0, down: loaded ? size(next) : 0 }
  })
  return {
    E: 200,
    A: pick(next, [500, 2000, 12500]),
    joints,
    members: bars.map(([a, b]) => (next() < 0.5 ? { from: joints[a]!.name, to: joints[b]!.name } : { from: joints[b]!.name, to: joints[a]!.name })),
  }
}

function frameOf(next: Random, members: number): { frame: Frame; choice: LoadChoice } {
  const { bays, storeys, places, at } = grid(next, members, 2)
  const hinge = next() < 0.5 ? 0 : next() * 0.3
  const bars: Frame['members'] = []
  const add = (a: number, b: number) => {
    const [from, to] = next() < 0.5 ? [a, b] : [b, a]
    bars.push({ from: `J${from}`, to: `J${to}`, group: pick(next, ['One', 'Two']), releaseFrom: next() < hinge, releaseTo: next() < hinge })
  }
  for (let level = 1; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) add(at(i, level - 1), at(i, level))
    for (let i = 0; i < bays; i++) add(at(i, level), at(i + 1, level))
    if (next() < 0.3) add(at(0, level - 1), at(1, level))
  }
  const joints = places.map(({ name, x, y, level }) => ({
    name,
    x,
    y,
    support: (level === 0 ? (next() < 0.6 ? 'fixed' : next() < 0.8 ? 'pin' : 'roller') : null) as FrameSupport | null,
  }))
  const lengthOf = (from: string, to: string) => {
    const [a, b] = [joints.find((j) => j.name === from)!, joints.find((j) => j.name === to)!]
    return direction(a, b).length
  }
  const loads = () =>
    Array.from({ length: whole(next, 0, Math.min(bars.length + 3, 80)) }, (): FrameLoad => {
      const kind = pick(next, ['joint', 'point', 'uniform'] as const)
      if (kind === 'joint') {
        const moment = next() < 0.3 ? size(next) : 0
        return { type: 'joint', joint: pick(next, joints).name, right: size(next), down: next() < 0.7 ? size(next) : 0, moment }
      }
      const { from, to } = pick(next, bars)
      const right = next() < 0.4 ? size(next) : 0
      if (kind === 'uniform') return { type: 'uniform', from, to, right, down: size(next) }
      const length = lengthOf(from, to)
      const place = next() < 0.15 ? pick(next, [0, length]) : Math.min(round(next() * length, 2), length)
      return { type: 'point', from, to, at: place, right, down: size(next) }
    })
  const frame: Frame = {
    joints,
    members: bars,
    groups: [
      { name: 'One', E: 200, A: 0.012, I: 2e-4 },
      { name: 'Two', E: 200, A: pick(next, [0.008, 1]), I: pick(next, [1.5e-4, 1e-5]) },
    ],
    cases: [{ name: 'Case 1', loads: loads() }, { name: 'Case 2', loads: loads() }],
    combinations: [{ name: 'Both', factors: [1.5, pick(next, [1.2, -1, 0])] }],
  }
  return { frame, choice: next() < 0.5 ? { kind: 'case', index: 0 } : { kind: 'combination', index: 0 } }
}

// --- Comparison ---

type Kind = 'force' | 'moment' | 'movement' | 'turn' | 'position'
type Values = Record<Kind, [number, number][]>

const ZERO = 1e-12
let zeroKinds = 0

const worst: Record<Kind, number> = { force: 0, moment: 0, movement: 0, turn: 0, position: 0 }
const failures: string[] = []

const empty = (): Values => ({ force: [], moment: [], movement: [], turn: [], position: [] })

function compare(label: string, values: Values, structure: unknown) {
  for (const kind of Object.keys(values) as Kind[]) {
    const pairs = values[kind]
    const largest = pairs.reduce((most, [a]) => Math.max(most, Math.abs(a)), 0)
    let off = 0
    for (const [a, b] of pairs) off = Math.max(off, Math.abs(a - b))
    if (off === 0) continue
    if (pairs.every(([a, b]) => Math.abs(a) < ZERO && Math.abs(b) < ZERO)) {
      zeroKinds++
      continue
    }
    const relative = off / largest
    if (relative <= 1e-9) worst[kind] = Math.max(worst[kind], relative)
    else failures.push(`${label}: ${kind} differs by ${off} where the largest is ${largest}\n${JSON.stringify(structure)}`)
  }
}

type Outcome = { ok: true } | { ok: false; kind: string; message: string }

/** Whether both solved. Otherwise both must have said the same. */
function both(label: string, a: Outcome, b: Outcome, structure: unknown, nullity?: () => number): boolean {
  if (a.ok && b.ok) return true
  if (a.ok !== b.ok || (!a.ok && !b.ok && a.kind !== b.kind)) {
    failures.push(`${label}: ${a.ok ? 'solved' : a.message} / ${b.ok ? 'solved' : b.message}\n${JSON.stringify(structure)}`)
  } else if (!a.ok && !b.ok && a.message !== b.message) {
    // Joint names may differ only where there is more than one way to move.
    if (a.kind === 'unstable' && nullity && nullity() > 1) namedDifferently++
    else failures.push(`${label}: ${a.message} / ${b.message}\n${JSON.stringify(structure)}`)
  }
  return false
}

let namedDifferently = 0
/** Members in each structure that solved, and 0 for one that did not. */
const sizes: [string, number][] = []
const counts = { solved: 0, unstable: 0, invalid: 0 }
const count = (result: Outcome) => counts[result.ok ? 'solved' : (result.kind as 'unstable' | 'invalid')]++

function checkBeam(label: string, beam: Beam) {
  const a = old.solveBeam(beam)
  const b = solveBeam(beam)
  count(a)
  sizes.push([label, a.ok ? beam.supports.length - 1 : 0])
  if (!both(label, a, b, beam) || !a.ok || !b.ok) return
  expect(b.segments.map((s) => [s.x0, s.x1]), label).toEqual(a.segments.map((s) => [s.x0, s.x1]))
  expect(b.reactions.map((r) => [r.x, r.type]), label).toEqual(a.reactions.map((r) => [r.x, r.type]))
  const values = empty()
  a.reactions.forEach((r, n) => {
    values.force.push([r.force, b.reactions[n]!.force])
    values.moment.push([r.moment, b.reactions[n]!.moment])
  })
  a.segments.forEach((s, n) => {
    const t = b.segments[n]!
    values.force.push([s.V0, t.V0])
    values.moment.push([s.M0, t.M0])
    values.turn.push([s.slope0, t.slope0])
    values.movement.push([s.y0, t.y0])
    expect(t.w).toBeCloseTo(s.w, 9)
  })
  a.stiffness.displacements.forEach((d, n) => values[n % 2 === 0 ? 'movement' : 'turn'].push([d, b.displacements[n]!]))
  for (const key of ['maxV', 'minV'] as const) values.force.push([a.extremes[key].value, b.extremes[key].value])
  for (const key of ['maxM', 'minM'] as const) values.moment.push([a.extremes[key].value, b.extremes[key].value])
  // Upward and downward peaks of the same size may be reported either way.
  values.movement.push([Math.abs(a.extremes.deflection.value), Math.abs(b.extremes.deflection.value)])
  compare(label, values, beam)
}

function checkTruss(label: string, truss: Truss) {
  const a = old.solveTruss(truss)
  const b = solveTruss(truss)
  count(a)
  sizes.push([label, a.ok ? truss.members.length : 0])
  if (!both(label, a, b, truss, () => trussNullity(truss)) || !a.ok || !b.ok) return
  const values = empty()
  a.members.forEach((m, n) => values.force.push([m.force, b.members[n]!.force]))
  a.reactions.forEach((r, n) => values.force.push([r.right, b.reactions[n]!.right], [r.up, b.reactions[n]!.up]))
  a.displacements.forEach((d, n) => values.movement.push([d.right, b.displacements[n]!.right], [d.up, b.displacements[n]!.up]))
  expect(b.isDeterminate).toBe(a.isDeterminate)
  compare(label, values, truss)
}

function checkFrame(label: string, frame: Frame, choice: LoadChoice) {
  const a = old.solveFrame(asOld(frame), choice)
  const b = solveFrame(frame, choice)
  count(a)
  sizes.push([label, a.ok ? frame.members.length : 0])
  if (!both(label, a, b, { frame, choice }, () => frameNullity(frame)) || !a.ok || !b.ok) return
  const values = empty()
  a.reactions.forEach((r, n) => {
    const t = b.reactions[n]!
    values.force.push([r.right, t.right], [r.up, t.up])
    values.moment.push([r.moment, t.moment])
  })
  a.movements.forEach((m, n) => {
    const t = b.movements[n]!
    values.movement.push([m.right, t.right], [m.up, t.up])
    expect(t.turn === null).toBe(m.turn === null)
    values.turn.push([m.turn ?? 0, t.turn ?? 0])
  })
  a.members.forEach((member, n) => {
    const other = b.members[n]!
    expect([other.start, other.end, other.segments.length], label).toEqual([member.start, member.end, member.segments.length])
    member.segments.forEach((s, k) => {
      const t = other.segments[k]!
      values.position.push([s.x0, t.x0], [s.x1, t.x1])
      values.force.push([s.V0, t.V0], [s.N0, t.N0])
      values.moment.push([s.M0, t.M0])
      values.turn.push([s.slope0, t.slope0])
      values.movement.push([s.y0, t.y0], [s.u0, t.u0])
      expect(t.w).toBeCloseTo(s.w, 9)
      expect(t.p).toBeCloseTo(s.p, 9)
    })
    const [p, q] = [old.memberPeaks(member), memberPeaks(other)]
    values.force.push([Math.abs(p.N.value), Math.abs(q.N.value)], [Math.abs(p.V.value), Math.abs(q.V.value)])
    values.moment.push([Math.abs(p.M.value), Math.abs(q.M.value)])
  })
  const [p, q] = [old.findFramePeaks(a), findFramePeaks(b)]
  for (const [key, kind] of PEAKS) {
    const [one, two] = [p[key], q[key]]
    if (!one || !two || (one.member === two.member && Math.abs(one.x - two.x) < 1e-6)) {
      values[kind].push([Math.abs(one?.value ?? 0), Math.abs(two?.value ?? 0)])
      continue
    }
    // Two places within rounding of the same size, such as the two ends of a
    // symmetric frame. The values must agree at each of them.
    ties++
    for (const place of [one, two]) {
      values[kind].push([Math.abs(valueAt(a, key, place)), Math.abs(valueAt(b, key, place))])
    }
  }
  compare(label, values, { frame, choice })
}

const PEAKS = [
  ['tension', 'force'],
  ['compression', 'force'],
  ['shear', 'force'],
  ['moment', 'moment'],
  ['sideways', 'movement'],
  ['vertical', 'movement'],
] as const
let ties = 0

/** A value of the kind a peak is of, at a place, from the side that is larger. */
function valueAt(solution: { ok: boolean; members?: old.SolvedFrameBar[] }, key: (typeof PEAKS)[number][0], { member, x }: { member: number; x: number }) {
  const bar = solution.members![member]!
  const { left, right } = old.frameValuesAt(bar, Math.min(Math.max(x, 0), bar.length))
  const of = ({ N, V, M, u, y }: typeof left) =>
    ({ tension: N, compression: N, shear: V, moment: M, sideways: u * bar.cos - y * bar.sin, vertical: u * bar.sin + y * bar.cos })[key]
  return Math.abs(of(left)) > Math.abs(of(right)) ? of(left) : of(right)
}

// --- How many ways a mechanism can move ---

/** Columns that depend on the ones before, by elimination with row pivoting. */
function nullity(K: number[][]): number {
  const largest = Math.max(...K.map((row, i) => Math.abs(row[i]!)), 1)
  let rank = 0
  for (let c = 0; c < K.length; c++) {
    let p = rank
    for (let r = rank + 1; r < K.length; r++) if (Math.abs(K[r]![c]!) > Math.abs(K[p]![c]!)) p = r
    if (!(Math.abs(K[p]?.[c] ?? 0) > 1e-9 * largest)) continue
    ;[K[rank], K[p]] = [K[p]!, K[rank]!]
    for (let r = rank + 1; r < K.length; r++) {
      const factor = K[r]![c]! / K[rank]![c]!
      for (let k = c; k < K.length; k++) K[r]![k]! -= factor * K[rank]![k]!
    }
    rank++
  }
  return K.length - rank
}

const zeros = (n: number) => Array.from({ length: n }, () => new Array<number>(n).fill(0))

function trussNullity({ joints, members }: Truss): number {
  const K = zeros(2 * joints.length)
  const indexOf = new Map(joints.map((j, n) => [j.name, n]))
  for (const { from, to } of members) {
    const [i, j] = [indexOf.get(from)!, indexOf.get(to)!]
    const { length, cos, sin } = direction(joints[i]!, joints[j]!)
    const stretch = [-cos, -sin, cos, sin]
    const dofs = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1]
    dofs.forEach((row, r) => dofs.forEach((col, c) => (K[row]![col]! += (stretch[r]! * stretch[c]!) / length)))
  }
  const free = joints.flatMap((j, n) => [...(j.support === 'pin' ? [] : [2 * n]), ...(j.support === null ? [2 * n + 1] : [])])
  return nullity(free.map((r) => free.map((c) => K[r]![c]!)))
}

function frameNullity({ joints, members, groups }: Frame): number {
  const K = zeros(3 * joints.length)
  const indexOf = new Map(joints.map((j, n) => [j.name, n]))
  for (const member of members) {
    const bar = readBar(member, joints, indexOf, groups)
    // Unit stiffness, which moves freely in the same ways.
    const k = localStiffness({ ...bar, EA: 100, EI: 100 })
    const T = rotation(bar.cos, bar.sin)
    bar.dofs.forEach((row, r) =>
      bar.dofs.forEach((col, c) => {
        let sum = 0
        for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) sum += T[a]![r]! * k[a]![b]! * T[b]![c]!
        K[row]![col]! += sum
      }),
    )
  }
  const turning = (name: string) => members.some((m) => (m.from === name && !m.releaseFrom) || (m.to === name && !m.releaseTo))
  const free = joints.flatMap(({ name, support }, n) => [
    ...(support === 'pin' || support === 'fixed' ? [] : [3 * n]),
    ...(support === null ? [3 * n + 1] : []),
    ...(support !== 'fixed' && turning(name) ? [3 * n + 2] : []),
  ])
  return nullity(free.map((r) => free.map((c) => K[r]![c]!)))
}

// --- The runs ---

describe('the engine agrees with the reference solver', () => {
  it('on 1,100 beams', { timeout: 120_000 }, () => {
    const next = random(11)
    for (let n = 0; n < 1100; n++) checkBeam(`beam ${n}`, beamOf(next, membersWanted(next)))
  })

  it('on 1,000 trusses', { timeout: 120_000 }, () => {
    const next = random(22)
    for (let n = 0; n < 1000; n++) checkTruss(`truss ${n}`, trussOf(next, membersWanted(next)))
  })

  it('on 1,200 frames', { timeout: 120_000 }, () => {
    const next = random(33)
    for (let n = 0; n < 1200; n++) {
      const { frame, choice } = frameOf(next, membersWanted(next))
      checkFrame(`frame ${n}`, frame, choice)
    }
  })

  it('on one of each with about 1,000 members', { timeout: 300_000 }, () => {
    const next = random(44)
    const xs = Array.from({ length: 1000 }, () => round(1 + next() * 7, 3)).reduce((all, l) => [...all, round(all.at(-1)! + l, 3)], [0])
    const length = xs.at(-1)!
    const loads = Array.from({ length: 1500 }, (_, n): Load => {
      const x = round(next() * (length - 4), 3)
      if (n % 3 === 0) return { type: 'udl', start: x, end: round(x + 0.5 + next() * 3, 3), w: size(next) }
      return n % 3 === 1 ? { type: 'point', x, P: size(next) } : { type: 'moment', x, M: size(next) }
    })
    const supports = xs.map((x, n): Support => ({ type: n === 0 ? 'pin' : 'roller', x }))
    checkBeam('large beam', { length, E: 200, I: 1e-4, supports, loads })
    const truss = trussOf(random(46), 1000)
    checkTruss('large truss', { ...truss, joints: truss.joints.map((j) => ({ ...j, support: j.y === 0 ? 'pin' : null })) })
    const { frame, choice } = frameOf(random(45), 1000)
    checkFrame('large frame', { ...frame, joints: frame.joints.map((j) => ({ ...j, support: j.y === 0 ? 'fixed' : null })) }, choice)
    const large = sizes.filter(([label]) => label.startsWith('large'))
    console.info(large)
    for (const [label, members] of large) expect(members, label).toBeGreaterThan(800)
  })

  it('within 1e-9 everywhere', () => {
    console.info({ counts, namedDifferently, ties, zeroKinds, worst, failures: failures.length })
    expect(failures.slice(0, 5)).toEqual([])
    expect(failures.length).toBe(0)
  })

  /**
   * The reference wrote up shear that was zero at the end of a segment as
   * passing through zero, whenever rounding put it just inside. Those lines go.
   */
  function withoutNoise(solution: ReturnType<typeof old.solveBeam>, working: ReturnType<typeof old.explain>) {
    if (!solution.ok) return working
    const noise = solution.segments.flatMap((segment) => {
      const { x0, x1, V0, M0, w } = segment
      const x = x0 + V0 / w
      if (!(x > x0 && x < x1 && (x <= x0 + 1e-9 || x >= x1 - 1e-9))) return []
      const [constant, slope] = polynomials(segment).V
      const M = M0 + (V0 * (x - x0)) / 2
      return [`${sum([{ value: constant }, { value: slope, tail: 'x' }])} = 0, so x = ${format(x)} m, where M = ${format(M)} kN·m`]
    })
    for (const step of working.steps) step.blocks = step.blocks.filter((block) => block.kind !== 'equation' || !noise.includes(block.text))
    return working
  }

  it('and writes the same working', { timeout: 120_000 }, () => {
    const next = random(55)
    let compared = 0
    const differing: string[] = []
    const same = (label: string, a: unknown, b: unknown) => {
      compared++
      const [p, q] = [JSON.stringify(a, null, 1).split('\n'), JSON.stringify(b, null, 1).split('\n')]
      const at = p.findIndex((line, n) => line !== q[n])
      if (at >= 0 || p.length !== q.length) differing.push(`${label}: ${p[at]} / ${q[at]}`)
    }
    for (let n = 0; n < 300; n++) {
      const beam = beamOf(next, whole(next, 1, 8))
      const [a, b] = [old.solveBeam(beam), solveBeam(beam)]
      if (a.ok && b.ok) same(`beam ${n}`, withoutNoise(a, old.explain(beam, a)), explain(beam, b))
      const truss = trussOf(next, whole(next, 3, 20))
      const [c, d] = [old.solveTruss(truss), solveTruss(truss)]
      if (c.ok && d.ok) same(`truss ${n}`, old.explainTruss(truss, c), explainTruss(truss, d))
      const { frame, choice } = frameOf(next, whole(next, 1, 12))
      const [e, f] = [old.solveFrame(asOld(frame), choice), solveFrame(frame, choice)]
      if (e.ok && f.ok) same(`frame ${n}`, old.explainFrame(asOld(frame), choice, e), explainFrame(frame, choice, f))
    }
    console.info(`working: ${differing.length} of ${compared} differ`)
    expect(differing.slice(0, 20)).toEqual([])
  })
})
