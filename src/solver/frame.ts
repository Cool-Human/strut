import { fixedEndForces } from './fixedEnd'
import { buildFrameSegments, type MemberLoads } from './frameMembers'
import type {
  Frame,
  FrameBar,
  FrameJoint,
  FrameLoad,
  FrameReaction,
  FrameResult,
  LoadChoice,
  MemberGroup,
  SolvedFrameBar,
} from './frameTypes'
import { checkLayout, direction, list } from './layout'
import { solveLinear } from './linear'
import type { Problem } from './types'

/** A member as read, with what is needed to solve it. */
export interface Bar {
  start: string
  end: string
  length: number
  cos: number
  sin: number
  EA: number
  EI: number
  releaseStart: boolean
  releaseEnd: boolean
  dofs: number[]
  loads: MemberLoads
}

/** Solves a frame for one case or combination, or says why it cannot be solved. */
export function solveFrame(frame: Frame, choice: LoadChoice): FrameResult {
  const { joints, members, groups } = frame
  const loads = chosenLoads(frame, choice)
  const layout = checkLayout(joints, members)
  if (layout) return invalid(layout)
  const badGroup = checkGroups(members, groups)
  if (badGroup) return invalid(badGroup)

  const indexOf = new Map(joints.map((joint, n) => [joint.name, n]))
  const bars = members.map((member): Bar => readBar(member, joints, indexOf, groups))
  const badLoad = applyLoads(loads, bars, indexOf) ?? findStrayMoment(loads, joints, members)
  if (badLoad) return invalid(badLoad)
  const unsupported = findUnsupported(joints)
  if (unsupported) return unsupported

  const size = joints.length * 3
  const K = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  const F = new Array<number>(size).fill(0)
  for (const load of loads) {
    if (load.type !== 'joint') continue
    const n = indexOf.get(load.joint)!
    F[3 * n]! += load.right
    F[3 * n + 1]! -= load.down
    F[3 * n + 2]! += load.moment
  }

  const parts = bars.map((bar) => {
    const k = localStiffness(bar)
    const fixed = fixedForces(bar)
    const T = rotation(bar.cos, bar.sin)
    const global = transpose(T)
    const inGlobal = multiply(global, multiply(k, T))
    const held = times(global, fixed)
    bar.dofs.forEach((row, r) => {
      bar.dofs.forEach((col, c) => (K[row]![col]! += inGlobal[r]![c]!))
      F[row]! -= held[r]!
    })
    return { k, fixed, T }
  })

  const turns = joints.map((joint) => joint.support === 'fixed' || hasTurning(joint.name, members))
  const free = joints.flatMap(({ support }, n) => [
    ...(support === 'pin' || support === 'fixed' ? [] : [3 * n]),
    ...(support === null ? [3 * n + 1] : []),
    ...(support !== 'fixed' && turns[n] ? [3 * n + 2] : []),
  ])
  const solved = solveLinear(
    free.map((r) => free.map((c) => K[r]![c]!)),
    free.map((r) => F[r]!),
    true,
  )
  if (!solved.ok) return mechanism(joints, free, solved.motion)

  const displacements = new Array<number>(size).fill(0)
  free.forEach((dof, n) => (displacements[dof] = solved.x[n]!))

  const solvedBars = bars.map((bar, n): SolvedFrameBar => {
    const { k, fixed, T } = parts[n]!
    const moved = times(T, bar.dofs.map((dof) => displacements[dof]!))
    const ends = times(k, moved).map((force, r) => force + fixed[r]!)
    const { dofs: _, loads: onBar, ...rest } = bar
    const segments = buildFrameSegments(rest, onBar, ends, moved)
    return { ...rest, segments }
  })

  const unbalanced = K.map((row, r) => row.reduce((sum, k, c) => sum + k * displacements[c]!, 0) - F[r]!)
  const reactions = joints.flatMap(({ name, support }, n): FrameReaction[] =>
    support
      ? [
          {
            joint: name,
            type: support,
            right: support === 'roller' ? 0 : unbalanced[3 * n]!,
            up: unbalanced[3 * n + 1]!,
            moment: support === 'fixed' ? unbalanced[3 * n + 2]! : 0,
          },
        ]
      : [],
  )
  return {
    ok: true,
    members: solvedBars,
    reactions,
    movements: joints.map((_, n) => ({
      right: displacements[3 * n]!,
      up: displacements[3 * n + 1]!,
      turn: turns[n] ? displacements[3 * n + 2]! : null,
    })),
    loads,
    stiffness: { K, F, free, displacements },
  }
}

const invalid = (message: string): Problem => ({ ok: false, kind: 'invalid', message })
const unstable = (reason: string): Problem => ({ ok: false, kind: 'unstable', message: `Unstable: ${reason}` })

/** The loads of a case, or of every case in a combination times its factor. */
function chosenLoads({ cases, combinations }: Frame, { kind, index }: LoadChoice): FrameLoad[] {
  if (kind === 'case') return cases[index]?.loads ?? []
  const factors = combinations[index]?.factors ?? []
  return cases.flatMap(({ loads }, n) => {
    const factor = factors[n] ?? 0
    if (factor === 0) return []
    return loads.map((load): FrameLoad => {
      const scaled = { ...load, right: load.right * factor, down: load.down * factor }
      return scaled.type === 'joint' ? { ...scaled, moment: scaled.moment * factor } : scaled
    })
  })
}

function checkGroups(members: FrameBar[], groups: MemberGroup[]): string | null {
  for (const group of groups) {
    for (const property of ['E', 'A', 'I'] as const) {
      const value = group[property]
      if (!(Number.isFinite(value) && value > 0)) return `Group ${group.name} needs an ${property} greater than zero.`
    }
  }
  const stray = members.find((member) => !groups.some((group) => group.name === member.group))
  return stray ? `Member ${stray.from}${stray.to} has no group. Choose one.` : null
}

export function readBar(member: FrameBar, joints: FrameJoint[], indexOf: Map<string, number>, groups: MemberGroup[]): Bar {
  const from = joints[indexOf.get(member.from)!]!
  const to = joints[indexOf.get(member.to)!]!
  // Read from the left end, or from the bottom if vertical.
  const level = Math.abs(to.x - from.x) < 1e-9
  const swapped = level ? to.y < from.y : to.x < from.x
  const [start, end] = swapped ? [to, from] : [from, to]
  const { E, A, I } = groups.find((group) => group.name === member.group)!
  const i = indexOf.get(start.name)!
  const j = indexOf.get(end.name)!
  return {
    start: start.name,
    end: end.name,
    ...direction(start, end),
    // GPa = 10⁶ kN/m²
    EA: E * 1e6 * A,
    EI: E * 1e6 * I,
    releaseStart: swapped ? member.releaseTo : member.releaseFrom,
    releaseEnd: swapped ? member.releaseFrom : member.releaseTo,
    dofs: [3 * i, 3 * i + 1, 3 * i + 2, 3 * j, 3 * j + 1, 3 * j + 2],
    loads: { points: [], along: 0, across: 0 },
  }
}

/** Puts each load on its member, along and across it, or says what is wrong. */
export function applyLoads(loads: FrameLoad[], bars: Bar[], indexOf: Map<string, number>): string | null {
  for (const load of loads) {
    const sizes = load.type === 'joint' ? [load.right, load.down, load.moment] : [load.right, load.down]
    const bar =
      load.type === 'joint'
        ? undefined
        : bars.find(
            ({ start, end }) => (start === load.from && end === load.to) || (start === load.to && end === load.from),
          )
    if (load.type === 'joint' ? !indexOf.has(load.joint) : !bar) {
      return 'A load is on something that was deleted. Remove it.'
    }
    if (!sizes.every(Number.isFinite)) return 'A load has no size. Enter a number.'
    if (load.type === 'joint' || !bar) continue

    const along = load.right * bar.cos - load.down * bar.sin
    const across = -load.right * bar.sin - load.down * bar.cos
    if (load.type === 'uniform') {
      bar.loads.along += along
      bar.loads.across += across
      continue
    }
    if (!(load.at >= -1e-9 && load.at <= bar.length + 1e-9)) return `A load on ${load.from}${load.to} is not on the member.`
    let a = load.from === bar.start ? load.at : bar.length - load.at
    // Rounding must not leave a sliver of member beside an end.
    if (a < 1e-9) a = 0
    if (a > bar.length - 1e-9) a = bar.length
    bar.loads.points.push({ a, along, across })
  }
  return null
}

/** Whether any member end at a joint passes moment to it. */
const hasTurning = (name: string, members: FrameBar[]) =>
  members.some((m) => (m.from === name && !m.releaseFrom) || (m.to === name && !m.releaseTo))

function findStrayMoment(loads: FrameLoad[], joints: FrameJoint[], members: FrameBar[]): string | null {
  for (const { name, support } of joints) {
    if (support === 'fixed' || hasTurning(name, members)) continue
    const moment = loads.reduce((sum, l) => (l.type === 'joint' && l.joint === name ? sum + l.moment : sum), 0)
    if (Math.abs(moment) > 1e-9) {
      return `The moment at ${name} has nothing to act on, because every member end there is released. Remove the moment or a release.`
    }
  }
  return null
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
const transpose = (A: number[][]) => A[0]!.map((_, c) => A.map((row) => row[c]!))
const multiply = (A: number[][], B: number[][]) => A.map((row) => times(transpose(B), row))

/** Explains how the whole frame could move without deforming, or null. */
function findUnsupported(joints: FrameJoint[]): Problem | null {
  const held = joints.filter((joint) => joint.support)
  const [first] = held
  if (!first) {
    return unstable('the frame has no supports, so nothing holds it up. Add a fixed support, or a pin and a roller.')
  }
  if (held.every((joint) => joint.support === 'roller')) {
    return unstable(
      held.length === 1
        ? 'one roller cannot hold the frame still. Add a pin or fixed support at another joint.'
        : 'every support is a roller. Rollers hold the frame up but let it slide sideways, so nothing stops it rolling away. Change one roller to a pin.',
    )
  }
  if (held.length === 1 && first.support === 'pin') {
    return unstable(`with only one pin, the frame can spin around ${first.name}. Add another support, or make this one fixed.`)
  }
  return null
}

/** Names the joints that can move without bending or stretching any member. */
function mechanism(joints: FrameJoint[], free: number[], motion: number[]): Problem {
  const largest = Math.max(...motion.map(Math.abs))
  const moves = (wanted: (part: number) => boolean) =>
    free.filter((dof, n) => wanted(dof % 3) && Math.abs(motion[n]!) > 1e-6 * largest)
  // Judge by joints that shift; a mechanism that only turns them is rare.
  const shifting = moves((part) => part < 2)
  const dofs = shifting.length > 0 ? shifting : moves((part) => part === 2)
  const names = [...new Set(dofs.map((dof) => Math.floor(dof / 3)))].map((n) => joints[n]!.name)
  const who = names.length > 4 ? 'several joints' : `${names.length === 1 ? 'joint' : 'joints'} ${list(names)}`
  return unstable(
    `the frame can move, because ${who} can move without bending or stretching any member. Add a support or a diagonal member, or remove a release.`,
  )
}
