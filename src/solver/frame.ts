import { allFinite, FAILED, held, MOMENT, pack, POINT, readOutput, showsInMm, solveJob, UNIFORM, type Job } from './job'
import type {
  Frame,
  FrameBar,
  FrameJoint,
  FrameLoad,
  FrameReaction,
  FrameResult,
  FrameSegment,
  LoadChoice,
  MemberGroup,
  SolvedFrameBar,
} from './frameTypes'
import { evaluate } from './diagrams'
import { barName, checkLayout, direction, isTooFar, list, TOO_LARGE } from './layout'
import type { Problem } from './types'

/** The loads on one member, resolved along it and to its left. */
export interface MemberLoads {
  /** `a` is measured from the member's start. */
  points: { a: number; along: number; across: number }[]
  /** Uniform loads over the whole member, kN/m. */
  along: number
  across: number
  /** Uniform loads from `a` to `b`, kN/m. */
  parts: { a: number; b: number; along: number; across: number }[]
  /** kN·m, anticlockwise positive. */
  moments: { a: number; moment: number }[]
}

/** A member as read, with what is needed to solve it. */
export interface Bar {
  start: string
  end: string
  name?: string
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
export const solveFrame = (frame: Frame, choice: LoadChoice): FrameResult => solveJob(prepareFrame(frame, choice))

/** Checks a frame and packs it for the engine, or says why it cannot be solved. */
export function prepareFrame(frame: Frame, choice: LoadChoice): Problem | Job<FrameResult> {
  const { joints, members, groups } = frame
  if (joints.some(({ x, y }) => isTooFar(x, y))) return invalid(TOO_LARGE)
  const loads = chosenLoads(frame, choice)
  // A factor can take a sound load past the largest number there is.
  if (choice.kind === 'combination' && !allFinite(loads) && allFinite(frame.cases)) return FAILED
  const layout = checkLayout(joints, members)
  if (layout) return invalid(layout)
  const badGroup = checkGroups(members, groups)
  if (badGroup) return invalid(badGroup)

  const indexOf = new Map(joints.map((joint, n) => [joint.name, n]))
  const bars = members.map((member): Bar => readBar(member, joints, indexOf, groups))
  const onMembers: number[] = []
  const turning = turningJoints(members)
  const badLoad =
    applyLoads(loads, bars, indexOf, (row) => onMembers.push(...row)) ?? findStrayMoment(loads, joints, turning)
  if (badLoad) return invalid(badLoad)
  const unsupported = findUnsupported(joints)
  if (unsupported) return unsupported

  // [right, up, moment] on each joint.
  const onJoints = joints.map((): [number, number, number] => [0, 0, 0])
  for (const load of loads) {
    if (load.type !== 'joint') continue
    const total = onJoints[indexOf.get(load.joint)!]!
    total[0] += load.right
    total[1] -= load.down
    total[2] += load.moment
  }
  const turns = joints.map((joint) => joint.support === 'fixed' || turning.has(joint.name))
  const free: number[] = []
  joints.forEach(({ support }, n) => {
    if (support !== 'pin' && support !== 'fixed') free.push(3 * n)
    if (support === null) free.push(3 * n + 1)
    if (support !== 'fixed' && turns[n]) free.push(3 * n + 2)
  })
  const { input, nodesAt, membersAt } = pack(joints.length, bars.length, onMembers)
  joints.forEach(({ x, y, support }, n) => {
    const at = nodesAt + 6 * n
    const load = onJoints[n]!
    input[at] = x
    input[at + 1] = y
    input[at + 2] = held(support === 'pin' || support === 'fixed', support !== null, support === 'fixed')
    input[at + 3] = load[0]
    input[at + 4] = load[1]
    input[at + 5] = load[2]
  })
  // Each member goes in as it is read, so its loads and results are measured
  // from the same end here and in the engine.
  bars.forEach(({ dofs, EA, EI, releaseStart, releaseEnd }, n) => {
    const at = membersAt + 6 * n
    input[at] = dofs[0]! / 3
    input[at + 1] = dofs[3]! / 3
    input[at + 2] = EA
    input[at + 3] = EI
    input[at + 4] = Number(releaseStart)
    input[at + 5] = Number(releaseEnd)
  })

  const finish = (output: Float64Array): FrameResult => {
    const solved = readOutput(output, joints.length, bars.length)
    if (solved.status === 'bad') return FAILED
    if (solved.status === 'mechanism') return mechanism(joints, free, solved.motion)
    const solvedBars = bars.map((bar, n): SolvedFrameBar => {
      const { length, cos, sin, first, count } = solved.member(n)
      const segments = Array.from({ length: count }, (_, k): FrameSegment => {
        const [x0, x1, V0, M0, slope0, y0, w, N0, p, u0] = solved.segment(first + k) as unknown as number[]
        return { x0: x0!, x1: x1!, V0: V0!, M0: M0!, slope0: slope0!, y0: y0!, w: w!, N0: N0!, p: p!, u0: u0! }
      })
      const { start, end, name, EA, EI, releaseStart, releaseEnd } = bar
      return { start, end, ...(name !== undefined && { name }), length, cos, sin, EA, EI, releaseStart, releaseEnd, segments }
    })
    const { movements, reactions: held3 } = solved
    const reactions = joints.flatMap(({ name, support }, n): FrameReaction[] =>
      support
        ? [{ joint: name, type: support, right: held3[3 * n]!, up: held3[3 * n + 1]!, moment: held3[3 * n + 2]! }]
        : [],
    )
    const result: FrameResult = {
      ok: true,
      members: solvedBars,
      reactions,
      movements: joints.map((_, n) => {
        const turn = movements[3 * n + 2]!
        return { right: movements[3 * n]!, up: movements[3 * n + 1]!, turn: Number.isNaN(turn) ? null : turn }
      }),
      loads,
      stiffness: { free, load: Array.from(solved.loads), matrix: solved.matrix },
    }
    return isShowable(result) ? result : FAILED
  }
  return { input, finish }
}

/** The diagrams work values out from the stretches, so those must be finite as well. */
function isShowable(result: Extract<FrameResult, { ok: true }>): boolean {
  return (
    allFinite({ ...result, movements: result.movements.map(({ right, up, turn }) => [right, up, turn ?? 0]) }) &&
    result.movements.every(({ right, up }) => showsInMm(right) && showsInMm(up)) &&
    result.members.every(({ segments, EI }) =>
      segments.every((segment) =>
        [segment.x0, (segment.x0 + segment.x1) / 2, segment.x1].every((x) => {
          const { V, M, y } = evaluate(segment, x, EI)
          return Number.isFinite(V) && Number.isFinite(M) && showsInMm(y)
        }),
      ),
    )
  )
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
      if (load.type === 'moment') return { ...load, moment: load.moment * factor }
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
  return stray ? `Member ${barName(stray)} has no group. Choose one.` : null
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
    name: member.name,
    ...direction(start, end),
    // GPa = 10⁶ kN/m²
    EA: E * 1e6 * A,
    EI: E * 1e6 * I,
    releaseStart: swapped ? member.releaseTo : member.releaseFrom,
    releaseEnd: swapped ? member.releaseFrom : member.releaseTo,
    dofs: [3 * i, 3 * i + 1, 3 * i + 2, 3 * j, 3 * j + 1, 3 * j + 2],
    loads: { points: [], along: 0, across: 0, parts: [], moments: [] },
  }
}

/**
 * Puts each load on its member, along and across it, or says what is wrong.
 * `each` is told of every member load as the engine takes it.
 */
export function applyLoads(
  loads: FrameLoad[],
  bars: Bar[],
  indexOf: Map<string, number>,
  each: (row: number[]) => void = () => {},
): string | null {
  // By the joints at its ends, either way round, as one number.
  const count = indexOf.size
  const barOn = new Map<number, number>()
  bars.forEach(({ start, end }, n) => {
    const [i, j] = [indexOf.get(start)!, indexOf.get(end)!]
    barOn.set(i * count + j, n).set(j * count + i, n)
  })
  const barBetween = (from: string, to: string) => {
    const [i, j] = [indexOf.get(from), indexOf.get(to)]
    return i === undefined || j === undefined ? undefined : barOn.get(i * count + j)
  }
  for (const load of loads) {
    const sizes =
      load.type === 'joint'
        ? [load.right, load.down, load.moment]
        : load.type === 'moment'
          ? [load.moment]
          : [load.right, load.down]
    const n = load.type === 'joint' ? undefined : barBetween(load.from, load.to)
    const bar = n === undefined ? undefined : bars[n]
    if (load.type === 'joint' ? !indexOf.has(load.joint) : !bar) {
      return 'A load is on something that was deleted. Remove it.'
    }
    if (!sizes.every(Number.isFinite)) return 'A load has no size. Enter a number.'
    if (load.type === 'joint' || n === undefined || !bar) continue

    const named = () => barName({ name: bar.name, from: load.from, to: load.to })
    const isOnBar = (at: number) => at >= -1e-9 && at <= bar.length + 1e-9
    /** A distance from the `from` joint, as a distance from the member's start. */
    const place = (at: number) => {
      const a = load.from === bar.start ? at : bar.length - at
      // Rounding must not leave a sliver of member beside an end.
      return a < 1e-9 ? 0 : a > bar.length - 1e-9 ? bar.length : a
    }
    const places = load.type === 'uniform' ? [] : load.type === 'part' ? [load.start, load.end] : [load.at]
    if (!places.every(isOnBar)) return `A load on ${named()} is not on the member.`

    if (load.type === 'moment') {
      const a = place(load.at)
      bar.loads.moments.push({ a, moment: load.moment })
      each([n, MOMENT, a, 0, 0, 0, load.moment])
      continue
    }
    const along = load.right * bar.cos - load.down * bar.sin
    const across = -load.right * bar.sin - load.down * bar.cos
    if (load.type === 'uniform') {
      bar.loads.along += along
      bar.loads.across += across
      each([n, UNIFORM, 0, bar.length, load.right, -load.down, 0])
    } else if (load.type === 'part') {
      if (!(load.end > load.start)) return `A load on ${named()} must end further along than it starts.`
      // The engine wants the nearer end to the member's start first.
      const ends = [place(load.start), place(load.end)]
      const [a, b] = [Math.min(...ends), Math.max(...ends)]
      bar.loads.parts.push({ a, b, along, across })
      each([n, UNIFORM, a, b, load.right, -load.down, 0])
    } else {
      const a = place(load.at)
      bar.loads.points.push({ a, along, across })
      each([n, POINT, a, 0, load.right, -load.down, 0])
    }
  }
  return null
}

/** The joints where some member end passes moment to the joint. */
function turningJoints(members: FrameBar[]): Set<string> {
  const turning = new Set<string>()
  for (const { from, to, releaseFrom, releaseTo } of members) {
    if (!releaseFrom) turning.add(from)
    if (!releaseTo) turning.add(to)
  }
  return turning
}

function findStrayMoment(loads: FrameLoad[], joints: FrameJoint[], turning: Set<string>): string | null {
  const moments = new Map<string, number>()
  for (const load of loads) {
    if (load.type === 'joint') moments.set(load.joint, (moments.get(load.joint) ?? 0) + load.moment)
  }
  for (const { name, support } of joints) {
    if (support === 'fixed' || turning.has(name)) continue
    if (Math.abs(moments.get(name) ?? 0) > 1e-9) {
      return `The moment at ${name} has nothing to act on, because every member end there is released. Remove the moment or a release.`
    }
  }
  return null
}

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
function mechanism(joints: FrameJoint[], free: number[], motion: Float64Array): Problem {
  const largest = free.reduce((most, dof) => Math.max(most, Math.abs(motion[dof]!)), 0)
  const moves = (wanted: (part: number) => boolean) =>
    free.filter((dof) => wanted(dof % 3) && Math.abs(motion[dof]!) > 1e-6 * largest)
  // Judge by joints that shift; a mechanism that only turns them is rare.
  const shifting = moves((part) => part < 2)
  const dofs = shifting.length > 0 ? shifting : moves((part) => part === 2)
  const names = [...new Set(dofs.map((dof) => Math.floor(dof / 3)))].map((n) => joints[n]!.name)
  const who = names.length > 4 ? 'several joints' : `${names.length === 1 ? 'joint' : 'joints'} ${list(names)}`
  return unstable(
    `the frame can move, because ${who} can move without bending or stretching any member. Add a support or a diagonal member, or remove a release.`,
  )
}
